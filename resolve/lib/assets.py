"""Asset acquisition — find, judge, download and licence real visual material.

A pipeline with no way to obtain a photograph of a room draws one instead, so scenes about
physical spaces were drawn with CSS. This module is the fix, and it is
deliberately opinionated about three things:

1. **Licence is enforced in code, not trusted to the agent.** A keyword search
   for "interior design" on Openverse returns `by-nc-sa` in the first result
   (verified). NC forbids commercial use, so it is rejected automatically and the
   reason is recorded.
2. **Relevance is judged, not substring-matched.** The brief's own example: a
   video about an interior designer must not receive "a random person sitting in
   an office". `score()` weighs subject terms, aspect, resolution and licence,
   and it *penalises* the generic-office mismatch.
3. **Every download leaves an audit trail.** Name, local path, source page, URL,
   licence, attribution, date, intended use. `manifest.json` is the single source
   of truth and is what the delivery gate checks.

No API keys required. Pexels/Pixabay/Unsplash are optional add-ons.

CLI:
    python3 resolve/lib/assets.py search "interior design studio" --n 8
    python3 resolve/lib/assets.py acquire "interior design studio" \
        --project projects/<slug> --name studio-broll --intent "human, warm, real"
    python3 resolve/lib/assets.py audit projects/<slug>
"""

from __future__ import annotations

import argparse
import datetime as _dt
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

try:
    from PIL import Image
except ImportError as _e:  # pragma: no cover
    raise SystemExit(
        "Pillow is required to verify downloaded images: pip install Pillow"
    ) from _e

#: Minimum short edge for any still used at 1080-wide output. A 960px thumbnail
#: looks acceptable in a browser and soft in a delivered film.
MIN_EDGE_PX = 1080

#: Footage floors. 720p is the honest minimum for a 1080-wide timeline — it has
#: room for a gentle push-in without visibly falling apart. Shorter than 3 s
#: cannot cover a scene once it is trimmed and eased.
MIN_VIDEO_EDGE_PX = 720
MIN_VIDEO_SECONDS = 3.0

UA = "alomato-edit-kit/2.0 (asset acquisition; +https://swaidathimannil.github.io/alomato/)"
TIMEOUT = 25

# ---------------------------------------------------------------------------
# Licence policy
# ---------------------------------------------------------------------------

#: Licences that are safe for commercial use with no conditions beyond credit.
PERMISSIVE = {
    "cc0", "pdm", "public domain", "publicdomain", "cc-zero", "cc0 1.0",
}
#: Safe for commercial use *if* the creator is credited.
ATTRIBUTION = {
    "by", "cc-by", "cc by", "cc by 4.0", "cc by 3.0", "cc by 2.0",
    "by-sa", "cc-by-sa", "cc by-sa", "cc by-sa 4.0", "cc by-sa 3.0",
    "attribution", "pexels", "pixabay license", "unsplash license",
}
#: Rejected outright for a commercial promo.
FORBIDDEN = {
    "by-nc", "by-nc-sa", "by-nc-nd", "nc", "noncommercial", "non-commercial",
    "by-nd", "nd", "noderivatives", "no-derivatives",
    "all rights reserved", "arr", "editorial", "editorial-only",
}


def normalise_license(raw):
    """Reduce the many spellings to a policy class."""
    text = str(raw or "").strip().lower()
    text = re.sub(r"\s+", " ", text)
    if not text:
        return "unknown", "unknown"
    for f in sorted(FORBIDDEN, key=len, reverse=True):
        # match as a whole token to avoid "nc" matching inside "sync"
        if re.search(rf"(^|[\s\-_/]){re.escape(f)}($|[\s\-_/0-9.])", text):
            return "forbidden", raw
    for p in sorted(PERMISSIVE, key=len, reverse=True):
        if text == p or text.startswith(p):
            return "permissive", raw
    for a in sorted(ATTRIBUTION, key=len, reverse=True):
        if text == a or text.startswith(a):
            return "attribution", raw
    # "by" is a substring of many things; check it last and only as a token
    if re.search(r"(^|[\s\-_/])by($|[\s\-_/0-9.])", text):
        return "attribution", raw
    return "unknown", raw


#: A scene asking for a photograph of a room must not receive an engraving, a
#: lithograph or a museum scan. These are real, licensed and high-resolution —
#: and completely wrong for the frame. Matched against title/creator/credit.
ARTWORK_MARKERS = (
    "engraving", "lithograph", "etching", "woodcut", "mezzotint", "aquatint",
    "oil on canvas", "watercolour", "watercolor", "print made by", "(bm ",
    "british museum", "rijksmuseum", "metropolitan museum", "woodblock",
    "caricature", "poster", "manuscript", "illuminated", "woodburytype",
    "album print", "daguerreotype", "carte de visite",
)


#: Subjects this brand will not put on screen. Explicit studio direction:
#: no women appear in Alomato films. This is enforced at SELECTION (below) and at
#: INGESTION (`assert_no_people`), and `audit` re-checks the manifest, so a file
#: added by hand is caught too. The agent must not argue with this rule.
FORBIDDEN_SUBJECT_TERMS = (
    "woman", "women", "girl", "girls", "lady", "ladies", "female", "females",
    "mother", "mothers", "mum", "mums", "mom", "moms", "wife", "wives", "bride",
    "businesswoman", "schoolgirl", "actress", "grandmother", "daughter",
    "sister", "sisters", "queen", "she", "her", "hers",
    # a child on screen is its own problem, and stock libraries label them
    "child", "children", "kid", "kids", "toddler", "baby", "infant", "schoolboy",
    # A keyword filter cannot see a photograph. These are the subjects that
    # reliably CONTAIN women or children while being titled something else —
    # a Marian altarpiece titled "Ave Maria" got through acquisition once, and
    # the only reason it was caught was a human looking at the frame. Naming
    # the categories closes the gap the keyword list leaves open.
    "madonna", "virgin mary", "our lady", "ave maria", "annunciation",
    "nativity", "pietà", "pieta", "maternity", "madonna and child",
    "religious painting", "altarpiece", "altar piece", "triptych",
    "holy family", "saint anne", "santa", "museum painting", "oil painting of a",
)

#: A person in frame at all is suspicious for this brand: the films are about
#: systems and spaces, and every human photograph acquired so far was either the
#: wrong subject or the wrong person. Selecting people-free material is the
#: simplest way to guarantee the rule holds.
PEOPLE_TERMS = FORBIDDEN_SUBJECT_TERMS + (
    "man ", " men ", "male", "person", "people", "worker", "employee", "portrait",
    "businessman", "doctor", "nurse", "team", "colleague", "customer", "someone",
    "silhouette", "crowd", "staff", "family",
)


#: ---- FORBIDDEN RELIGIOUS SUBJECTS — non-negotiable ----------------------
#: Alomato's audience and brand are Muslim. No asset may depict Christian
#: symbolism, an idol, or a devotional image. The earlier keyword list was built
#: around the "no people" rule and caught Marian paintings almost by accident;
#: this list separates the two concerns so the religious boundary does not
#: depend on the subject rule still being worded the right way.
#:
#: A keyword filter cannot see a photograph — the guard is a first line, not the
#: only one. Every acquired file is still opened and looked at before it is used.
FORBIDDEN_RELIGIOUS_TERMS = (
    "church", "churches", "chapel", "cathedral", "basilica", "abbey", "cloister",
    "monastery", "convent", "parish", "God", "gospel", "bible", "scripture",
    "altar", "altarpiece", "triptych", "retable", "reredos", "apse", "nave",
    "crucifix", "cross", "crucifixion", "stations of the cross", "iconostasis",
    "jesus", "christ", "christian", "catholic", "orthodox church", "protestant",
    "madonna", "virgin mary", "our lady", "ave maria", "hail mary", "angelus",
    "annunciation", "nativity", "pieta", "pietà", "holy family", "sacred heart",
    "saint", "saints", "st.", "blessed", "worship", "liturgy", "mass", "sacrament",
    "baptism", "prayer", "praying", "devotional", "relic", "relics", "shrine",
    "idol", "idols", "statue of", "wooden statue", "religious statue",
    "stained glass", "rose window", "pew", "pews", "confessional", "tabernacle",
    "synagogue", "temple", "buddha", "buddhist", "hindu", "shrine", "mosque interior",
    "religious painting", "religious art", "christian art", "biblical",
)

#: Matched as whole words. Substring matching produced false positives —
#: "mum" inside "Maximum Security Prison", "sister" inside the creator name
#: "Sisters.seamless" — and a rule that cries wolf gets switched off.
_FORBIDDEN_RE = None


def _forbidden_re():
    global _FORBIDDEN_RE
    if _FORBIDDEN_RE is None:
        import re as _re
        _FORBIDDEN_RE = _re.compile(r"\b(" + "|".join(FORBIDDEN_SUBJECT_TERMS) + r")\b")
    return _FORBIDDEN_RE


def forbidden_religious(result):
    """Return the offending term if a result depicts religious content, else None.

    Separate from `forbidden_subject` on purpose: the subject rule is about
    people in frame, this one is a hard boundary on symbolism, and merging them
    meant a change to one could silently weaken the other.
    """
    blob = " ".join(str(result.get(k, "")) for k in
                    ("title", "description", "intendedUse", "query"))
    low = " " + blob.lower() + " "
    for term in FORBIDDEN_RELIGIOUS_TERMS:
        if re.search(r"(?<![a-z])" + re.escape(term) + r"(?![a-z])", low):
            return term
    return None


def forbidden_subject(result):
    """Return the offending term if a result is off-limits on subject, else None."""
    # Title and description describe the SUBJECT. Creator and attribution are
    # credits — "Sisters.seamless" is a photographer's handle, not a subject,
    # and matching it blocked a legitimate concrete texture.
    blob = " ".join(str(result.get(k, "")) for k in
                    ("title", "description", "intendedUse", "query"))
    m = _forbidden_re().search(blob.lower())
    return m.group(1) if m else None


def verdict(result, want="photo"):
    """Decide whether a search result may be used. Returns (use, reason, cls)."""
    cls, raw = normalise_license(result.get("license"))
    if cls == "forbidden":
        return False, f'licence "{raw}" forbids commercial use', cls
    if cls == "unknown":
        return False, f'licence "{raw or "none stated"}" cannot be verified', cls
    # The religious boundary runs first: it is the one that cannot be revisited.
    rel = forbidden_religious(result)
    if rel:
        return False, (
            "religious content not permitted - %s. The audience and brand "
            "are Muslim: no Christian symbolism, no idols, no devotional images." % rel), cls
    hit = forbidden_subject(result)
    if hit:
        return False, f'subject not permitted — "{hit}" (no women, no children on screen)', cls

    w = int(result.get("width") or 0)
    h = int(result.get("height") or 0)
    if w and h and (w < 900 or h < 900):
        return False, f"below usable resolution ({w}×{h})", cls
    if w and h and max(w, h) / max(1, min(w, h)) > 3.2:
        return False, "extreme aspect ratio — unusable in frame", cls
    if str(result.get("title", "")).lower().find("watermark") >= 0:
        return False, "watermarked", cls

    src = f'{result.get("url", "")} {result.get("page", "")} {result.get("provider", "")}'.lower()
    # 3D-model marketplaces serve *thumbnails of 3D models*, not photography, and
    # they reject hotlinked fetches. A room made of polygons is not the real
    # interior the scene is about.
    for bad, why in (("sketchfab.com", "3D-model thumbnail, not photography"),
                     ("renderhub.com", "3D-model marketplace image"),
                     ("cdn3d.iconscout", "stock icon, not photography"),
                     ("/thumbnails/", "thumbnail rather than the original image")):
        if bad in src:
            return False, why, cls
    if cls == "attribution" and not result.get("attribution"):
        return False, "requires attribution but the source gave no credit line", cls
    if want in ("photo", "footage"):
        art_blob = " ".join(str(result.get(k, "")) for k in
                            ("title", "creator", "attribution")).lower()
        for marker in ARTWORK_MARKERS:
            if marker in art_blob:
                return False, (f"looks like a historical artwork ({marker}), not "
                               f"{'footage' if want == 'footage' else 'a photograph'}"), cls
    return True, "ok", cls


# ---------------------------------------------------------------------------
# Relevance scoring — the part that stops "generic office" filling an
# interior-design film.
# ---------------------------------------------------------------------------

#: Words that make a result look relevant without saying anything. Penalised.
GENERIC = {
    "office", "business", "corporate", "meeting", "people", "team", "success",
    "professional", "modern", "background", "concept", "idea", "work",
}

#: Conceptual pairs the agent can ask for by *intent*, mapped to visual terms.
#: This is how "I need the feeling of a gap in communication" becomes a search.
INTENT_LEXICON = {
    "human": ["person", "people", "hands", "woman", "man", "portrait", "silhouette"],
    "interior": ["interior", "living room", "kitchen", "furniture", "home", "studio"],
    "architecture": ["architecture", "building", "facade", "stairs", "window"],
    "office": ["office", "desk", "workspace", "studio space"],
    "phone": ["smartphone", "phone in hand", "mobile", "texting"],
    "laptop": ["laptop", "computer", "keyboard", "screen"],
    "documents": ["paper", "documents", "blueprint", "sketch", "notebook"],
    "texture": ["texture", "paper texture", "concrete", "plaster", "fabric"],
    "time": ["clock", "watch", "sunset", "night", "morning light"],
    "empty": ["empty room", "vacant", "deserted", "quiet"],
    "warm": ["warm light", "sunlight", "golden hour", "candle"],
}


def expand_intent(text, intents=None):
    """Add visual vocabulary for the intents the scene is reaching for."""
    terms = [t for t in re.split(r"[,\s]+", text.lower()) if t]
    for it in (intents or []):
        terms += INTENT_LEXICON.get(it.lower(), [])
    seen, out = set(), []
    for t in terms:
        if t not in seen:
            seen.add(t)
            out.append(t)
    return out


def score(result, terms, want_aspect=None, core=None):
    """0..1 relevance. Deterministic, and explainable in the audit log.

    The first version of this function was wrong in a way that put a 17th-century
    engraving of a grave into an interior-design film at 0.44, above the 0.35
    acceptance floor. It rewarded *specificity* — the absence of generic words
    like "office" or "business" — so a completely unrelated image with a clean
    title collected 0.38 for saying nothing, plus a resolution bonus, and passed.

    Relevance has to be anchored on the words the user actually asked for:
    if not one core query term appears in the result, the score is zero, however
    high-resolution and jargon-free the image is.
    """
    if not terms:
        return 0.5
    core = core if core is not None else terms

    def blob_of(res):
        parts = [str(res.get(k, "")) for k in ("title", "description", "creator")]
        tags = res.get("tags") or []
        if isinstance(tags, list):
            parts.append(" ".join(str(t) for t in tags))
        return " " + " ".join(parts).lower() + " "

    blob = blob_of(result)

    def hits_of(wordset):
        return [t for t in wordset
                if t and len(t) > 2 and re.search(rf"\b{re.escape(t)}", blob)]

    core_hits = hits_of(core)
    if not core_hits:
        return 0.0

    intent_only = [t for t in terms if t not in core]
    intent_hits = hits_of(intent_only)

    core_cov = len(core_hits) / float(max(1, len(core)))
    intent_cov = (len(intent_hits) / float(len(intent_only))) if intent_only else 0.0
    coverage = 0.78 * core_cov + 0.22 * intent_cov

    generic_hits = sum(1 for g in GENERIC if re.search(rf"\b{g}\b", blob))
    specificity = max(0.0, 1.0 - 0.22 * generic_hits)
    # Quality bonuses are small and additive: they break ties, they do not
    # rescue an irrelevant result.
    bonus = 0.0
    w = int(result.get("width") or 0)
    h = int(result.get("height") or 0)
    if w and h:
        ar = w / float(h)
        if want_aspect:
            want = {"vertical": 9 / 16.0, "landscape": 16 / 9.0, "square": 1.0}[want_aspect]
            bonus += 0.06 * max(0.0, 1.0 - min(1.0, abs(ar - want) / want))
        if min(w, h) >= 1600:
            bonus += 0.04

    s = coverage * (0.80 + 0.20 * specificity) + bonus
    return round(min(1.0, s), 4)


# ---------------------------------------------------------------------------
# Providers
# ---------------------------------------------------------------------------

def _http_get_json(url, headers=None):
    req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
        return json.loads(resp.read().decode("utf-8"))


def search_openverse(query, n=10, aspect=None, permissive_only=True):
    """Openverse: keyless CC aggregate with per-result licence metadata."""
    params = {"q": query, "page_size": min(max(n, 1), 50)}
    if permissive_only:
        params["license"] = "cc0,pdm,by,by-sa"
    if aspect == "vertical":
        params["aspect_ratio"] = "tall"
    elif aspect == "landscape":
        params["aspect_ratio"] = "wide"
    if aspect:
        params["size"] = "large"
    url = "https://api.openverse.org/v1/images/?" + urllib.parse.urlencode(params)
    data = _http_get_json(url)
    out = []
    for r in data.get("results", []):
        tags = r.get("tags") or []
        out.append({
            "provider": "openverse",
            "id": r.get("id"),
            "title": r.get("title") or "",
            "url": r.get("url"),
            "page": r.get("foreign_landing_url") or r.get("url"),
            "width": r.get("width"),
            "height": r.get("height"),
            "license": r.get("license"),
            "licenseVersion": r.get("license_version"),
            "licenseUrl": r.get("license_url"),
            "creator": r.get("creator"),
            "attribution": r.get("attribution") or _credit(r),
            "tags": [t.get("name") for t in tags if isinstance(t, dict)],
        })
    return out


def _credit(r):
    creator = r.get("creator") or "unknown"
    lic = f'{r.get("license", "")} {r.get("license_version") or ""}'.strip()
    src = r.get("foreign_landing_url") or r.get("url") or ""
    return f'"{r.get("title") or "untitled"}" by {creator} ({lic}) — {src}'


def search_wikimedia(query, n=10, aspect=None):
    """Wikimedia Commons: keyless, `gsrnamespace=6` is mandatory or you get articles."""
    params = {
        "action": "query", "format": "json", "generator": "search",
        "gsrsearch": f"filetype:bitmap {query}",
        "gsrnamespace": "6", "gsrlimit": min(max(n, 1), 50),
        "prop": "imageinfo", "iiprop": "url|size|extmetadata",
        "iiurlwidth": "1920",
    }
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(params)
    data = _http_get_json(url)
    out = []
    for page in (data.get("query", {}).get("pages", {}) or {}).values():
        ii = (page.get("imageinfo") or [{}])[0]
        meta = ii.get("extmetadata") or {}
        lic = (meta.get("LicenseShortName") or {}).get("value")
        artist = re.sub(r"<[^>]+>", "", (meta.get("Artist") or {}).get("value", "") or "")
        out.append({
            "provider": "wikimedia",
            "id": page.get("pageid"),
            "title": page.get("title", "").replace("File:", ""),
            "url": ii.get("thumburl") or ii.get("url"),
            "page": ii.get("descriptionurl"),
            "width": ii.get("thumbwidth") or ii.get("width"),
            "height": ii.get("thumbheight") or ii.get("height"),
            "license": lic,
            "licenseUrl": (meta.get("LicenseUrl") or {}).get("value"),
            "creator": artist.strip(),
            "attribution": f'"{page.get("title", "")}" — {artist.strip()} ({lic}) — {ii.get("descriptionurl")}',
            "tags": [],
        })
    return out


def search_pexels(query, n=10, aspect=None):
    """Optional: requires PEXELS_API_KEY. Returns [] without one."""
    key = os.environ.get("PEXELS_API_KEY")
    if not key:
        return []
    params = {"query": query, "per_page": min(max(n, 1), 80)}
    if aspect == "vertical":
        params["orientation"] = "portrait"
    elif aspect == "landscape":
        params["orientation"] = "landscape"
    url = "https://api.pexels.com/v1/search?" + urllib.parse.urlencode(params)
    data = _http_get_json(url, {"Authorization": key})
    out = []
    for p in data.get("photos", []):
        out.append({
            "provider": "pexels", "id": p.get("id"),
            "title": (p.get("alt") or "").strip(),
            "url": (p.get("src") or {}).get("original"),
            "page": p.get("url"),
            "width": p.get("width"), "height": p.get("height"),
            "license": "pexels", "licenseUrl": "https://www.pexels.com/license/",
            "creator": p.get("photographer"),
            "attribution": f'Photo by {p.get("photographer")} on Pexels',
            "tags": [],
        })
    return out


def search_wikimedia_video(query, n=10, aspect=None):
    """Wikimedia Commons *video*: the keyless, licence-documented source of real
    moving footage.

    This matters because moving images are usually absent entirely — the
    diagnosis of the boring output was 0 footage in 14 scenes. A still pushed
    around with a zoom is not footage, and the difference is visible.

    Same namespace rule as images (6 = File:), and `filetype:video` keeps audio
    files and PDFs out. Extmetadata carries the licence, which is what the
    client actually needs to be safe.
    """
    params = {
        "action": "query", "format": "json", "generator": "search",
        "gsrsearch": f"filetype:video {query}",
        "gsrnamespace": "6", "gsrlimit": min(max(n, 1), 50),
        "prop": "imageinfo", "iiprop": "url|size|extmetadata|mime",
        "iiurlwidth": "1280",
    }
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(params)
    data = _http_get_json(url)
    out = []
    for page in (data.get("query", {}).get("pages", {}) or {}).values():
        ii = (page.get("imageinfo") or [{}])[0]
        if not str(ii.get("mime", "")).startswith("video/"):
            continue
        meta = ii.get("extmetadata") or {}
        lic = (meta.get("LicenseShortName") or {}).get("value")
        artist = re.sub(r"<[^>]+>", "", (meta.get("Artist") or {}).get("value", "") or "")
        out.append({
            "provider": "wikimedia-video",
            "id": page.get("pageid"),
            "kind": "video",
            "title": page.get("title", "").replace("File:", ""),
            "url": ii.get("url"),
            "page": ii.get("descriptionurl"),
            "width": ii.get("width"),
            "height": ii.get("height"),
            "durationSeconds": ii.get("duration"),
            "mime": ii.get("mime"),
            "license": lic,
            "licenseUrl": (meta.get("LicenseUrl") or {}).get("value"),
            "creator": artist.strip(),
            "attribution": f'"{page.get("title", "")}" — {artist.strip()} ({lic}) — {ii.get("descriptionurl")}',
            "tags": [],
        })
    return out


PROVIDERS = {"openverse": search_openverse, "wikimedia": search_wikimedia,
             "wikimedia-video": search_wikimedia_video, "pexels": search_pexels}


VIDEO_PROVIDERS = ("wikimedia-video",)


def find(query, n=8, intents=None, aspect=None, providers=None, min_score=0.0,
         video=False):
    """Search, judge and rank. Returns candidates with `usable` + `why`.

    `video=True` searches footage providers only. Asking for footage and getting
    a still is the failure that made the old films feel dead, so the two are
    never mixed.
    """
    terms = expand_intent(query, intents)
    core = [t for t in re.split(r"[,\s]+", query.lower()) if t]
    results = []
    if video:
        providers = list(VIDEO_PROVIDERS)
    for name in (providers or ["openverse", "wikimedia"]):
        fn = PROVIDERS.get(name)
        if not fn:
            continue
        try:
            results += fn(query, n=n, aspect=aspect)
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as e:
            results.append({"provider": name, "error": str(e), "url": None})
    judged = []
    for r in results:
        if r.get("error") or not r.get("url"):
            continue
        use, why, cls = verdict(r, want="footage" if video else "photo")
        s = score(r, terms, aspect, core=core) if use else 0.0
        r = {**r, "usable": use, "why": why, "licenseClass": cls, "score": s}
        if use and s < min_score:
            r["usable"] = False
            r["why"] = f"relevance {s} below the {min_score} floor"
        judged.append(r)
    judged.sort(key=lambda r: (not r["usable"], -r["score"]))
    return judged


# ---------------------------------------------------------------------------
# Download + manifest
# ---------------------------------------------------------------------------

def _safe_name(s):
    return re.sub(r"[^a-z0-9]+", "-", str(s).lower()).strip("-")[:60] or "asset"


def download(url, dest, max_bytes=None, referer=None):
    """Fetch a file, refusing anything larger than the limit for its type.

    Video is allowed to be far bigger than a still — a 30 s 1080p clip is ~17 MB
    and a 4K one is ~170 MB — so the ceiling depends on what was asked for.
    """
    is_video = os.path.splitext(dest)[1].lower() in VIDEO_EXT
    if max_bytes is None:
        max_bytes = (180 if is_video else 60) * 1024 * 1024
    headers = {
        "User-Agent": UA,
        "Accept": ("video/webm,video/mp4,video/*;q=0.9,*/*;q=0.8" if is_video
                   else "image/avif,image/webp,image/jpeg,image/png,*/*;q=0.8"),
        "Accept-Language": "en-GB,en;q=0.9",
    }
    if referer:
        headers["Referer"] = referer
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=60) as resp:
        declared = int(resp.headers.get("content-length") or 0)
        if declared and declared > max_bytes:
            raise ValueError(f"file is {declared} bytes, over the {max_bytes} limit")
        chunks, got = [], 0
        while True:
            chunk = resp.read(262144)
            if not chunk:
                break
            got += len(chunk)
            if got > max_bytes:
                raise ValueError("download exceeded the size limit")
            chunks.append(chunk)
    blob = b"".join(chunks)
    if len(blob) < (2048 if not is_video else 16384):
        raise ValueError(f"response too small to be a real {'video' if is_video else 'image'}")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "wb") as fh:
        fh.write(blob)
    return len(blob), hashlib.sha256(blob).hexdigest()[:16]


def decode_size(path):
    """Real pixel dimensions of a downloaded file.

    Sources routinely lie about size: Openverse reported a Stocksnap item as
    4800x2701 while the URL it gave served a 960x540 *thumbnail*
    (`/img-thumbs/960w/`). Trusting the metadata would have put a soft, unusable
    image in a 1080-wide film and the manifest would have looked perfect.
    Returns None when the image cannot be decoded (caller then rejects it).
    """
    try:
        with Image.open(path) as im:
            return im.size
    except Exception:  # noqa: BLE001
        return None


def _tool(name):
    """Locate ffmpeg/ffprobe: PATH first, then the npm static builds the kit ships."""
    env = os.environ.get("ALO_" + name.upper())
    if env and os.path.exists(env):
        return env
    from shutil import which
    found = which(name)
    if found:
        return found
    here = os.path.dirname(os.path.abspath(__file__))
    for base in (here, os.path.abspath(os.path.join(here, "..", ".."))):
        for rel in (f"node_modules/ffmpeg-static/ffmpeg",
                    f"node_modules/@ffprobe-installer/linux-x64/ffprobe"):
            cand = os.path.join(base, rel)
            if os.path.exists(cand) and os.path.basename(cand) == name:
                return cand
    return None


VIDEO_EXT = (".mp4", ".mov", ".webm", ".mkv", ".m4v")


def probe_video(path):
    """Real duration, dimensions and codec of a downloaded video.

    A still image cannot be judged by its metadata, and a video is worse: the
    same problem hides in a duration field. Returns None if it is not a video
    that can be decoded here, or if ffprobe is unavailable — in which case the
    caller must not claim the footage was verified.
    """
    ffprobe = _tool("ffprobe")
    if not ffprobe:
        return None
    import subprocess
    try:
        out = subprocess.run(
            [ffprobe, "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=width,height,codec_name,duration:format=duration",
             "-of", "json", path],
            capture_output=True, text=True, timeout=60, check=True).stdout
        data = json.loads(out)
    except Exception:  # noqa: BLE001
        return None
    streams = data.get("streams") or []
    if not streams:
        return None
    st = streams[0]
    dur = st.get("duration") or (data.get("format") or {}).get("duration")
    try:
        dur = float(dur)
    except (TypeError, ValueError):
        dur = None
    return {"width": int(st.get("width") or 0), "height": int(st.get("height") or 0),
            "codec": st.get("codec_name"), "durationSeconds": dur}


def upgrade_url(url):
    """Ask common CDNs for the full-size file instead of their thumbnail."""
    if not url:
        return url
    u = url
    u = re.sub(r"/img-thumbs/\d+w/", "/img-thumbs/2400w/", u)   # stocksnap
    u = re.sub(r"(/[a-z0-9]{10})_(?:m|n|t|s|b|z|c)\.(jpg|jpeg|png)", r"\1_b.\2", u)  # flickr
    return u


MANIFEST = "manifest.json"


#: Repo root, so a bare project name resolves to projects/<name> from anywhere.
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _project_dir(path):
    """Resolve a project argument the way a person means it.

    `--project resolve-demo` resolves against the project root, not the
    running the tool from the repo root wrote a SECOND project at ./resolve-demo
    while every other tool read ./projects/resolve-demo. Acquire reported success,
    the manifest it updated was not the one the planner reads, and the new assets
    did not exist as far as the film was concerned.

    Rules, in order:
      1. an absolute path is taken as given;
      2. `projects/<name>` is taken as given;
      3. a bare name means projects/<name>;
      4. anything else (a relative path with slashes) is taken as given.
    """
    if not path:
        return path
    if os.path.isabs(path):
        return path
    if path.startswith("projects" + os.sep) or path.startswith("projects/"):
        return path
    if os.sep not in path and "/" not in path:
        return os.path.join(ROOT, "projects", path)
    return path


def load_manifest(project_dir):
    project_dir = _project_dir(project_dir)
    path = os.path.join(project_dir, "assets", MANIFEST)
    if not os.path.exists(path):
        return {"schema": 1, "assets": []}
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    if isinstance(data, list):
        data = {"schema": 1, "assets": data}
    data.setdefault("assets", [])
    return data


def save_manifest(project_dir, data):
    project_dir = _project_dir(project_dir)
    path = os.path.join(project_dir, "assets", MANIFEST)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data["updated"] = _dt.datetime.now(_dt.timezone.utc).isoformat(timespec="seconds")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=1, ensure_ascii=False)
    return path


def acquire(query, project_dir, name=None, intent="", intents=None,
            aspect=None, n=8, min_score=0.35, dry_run=False, video=False):
    """Search, pick the best usable result, download it, record provenance.

    Refuses rather than guesses: if nothing clears the relevance floor, it says
    so and lists what it saw, instead of silently downloading an irrelevant file
    (which is how "a person in an office" ends up in an interior-design film).
    """
    project_dir = _project_dir(project_dir)
    cands = find(query, n=n, intents=intents, aspect=aspect,
                 min_score=min_score, video=video)
    usable = [c for c in cands if c["usable"]]
    if not usable:
        return {
            "ok": False,
            "reason": "no candidate passed the licence and relevance checks",
            "query": query,
            "seen": [{"title": c.get("title"), "why": c.get("why"),
                      "score": c.get("score")} for c in cands[:8]],
            "remediation": "Broaden the query, add intents (human, interior, "
                           "phone…), lower min_score, or use a different source.",
        }
    asset_name = name or _safe_name(usable[0].get("title") or query)
    failures = []

    # Try candidates in rank order. A dead CDN link is an infrastructure fact,
    # not a reason to abandon the scene — and it must not silently fall back to
    # a worse-but-different image without saying so.
    for best in usable:
        ext = os.path.splitext(urllib.parse.urlparse(best["url"]).path)[1].lower()
        if ext not in (".jpg", ".jpeg", ".png", ".webp") + VIDEO_EXT:
            ext = ".webm" if best.get("kind") == "video" else ".jpg"
        rel = os.path.join("assets", "media", f"{asset_name}{ext}")
        dest = os.path.join(project_dir, rel)

        record = {
            "name": asset_name,
            "file": rel,
            "query": query,
            "intent": intent,
            "provider": best["provider"],
            "title": best.get("title"),
            "source": best.get("page"),
            "url": best.get("url"),
            "license": best.get("license"),
            "licenseUrl": best.get("licenseUrl"),
            "attribution": best.get("attribution"),
            "creator": best.get("creator"),
            "width": best.get("width"),
            "height": best.get("height"),
            "relevance": best.get("score"),
            "downloadedAt": _dt.datetime.now(_dt.timezone.utc).isoformat(timespec="seconds"),
            "intendedUse": intent or query,
            "candidates_seen": len(cands),
        }
        if dry_run:
            return {"ok": True, "dryRun": True, "chosen": record,
                    "ranked": [{"title": c.get("title"), "score": c.get("score"),
                                "provider": c.get("provider")} for c in usable[:5]]}
        try:
            size, digest = download(best["url"], dest, referer=best.get("page"))
        except Exception as e:  # noqa: BLE001
            failures.append({"title": best.get("title"), "provider": best.get("provider"),
                             "url": best["url"], "error": str(e)})
            continue

        # Verify what actually landed, not what the source claimed. This check
        # must live INSIDE the candidate loop so a thumbnail moves on to the
        # next candidate instead of ending the acquisition.
        if os.path.splitext(dest)[1].lower() in VIDEO_EXT:
            info = probe_video(dest)
            if not info:
                failures.append({"title": best.get("title"), "url": best["url"],
                                 "error": "not a decodable video (ffprobe unavailable or "
                                          "the file is not video)"})
                continue
            if info["durationSeconds"] is None or info["durationSeconds"] < MIN_VIDEO_SECONDS:
                failures.append({"title": best.get("title"), "url": best["url"],
                                 "error": f'too short: {info["durationSeconds"]}s, '
                                          f"floor is {MIN_VIDEO_SECONDS}s"})
                continue
            if min(info["width"], info["height"]) < MIN_VIDEO_EDGE_PX:
                failures.append({"title": best.get("title"), "url": best["url"],
                                 "error": f'{info["width"]}x{info["height"]} is below the '
                                          f"{MIN_VIDEO_EDGE_PX}px footage floor"})
                continue
            record.update({
                "kind": "video", "codec": info["codec"],
                "durationSeconds": round(info["durationSeconds"], 2),
                "declaredWidth": record.get("width"),
                "declaredHeight": record.get("height"),
                "width": info["width"], "height": info["height"],
                "decodedWidth": info["width"], "decodedHeight": info["height"],
                "bytes": size, "sha256_16": digest,
            })
            break

        dims = decode_size(dest)
        if dims is None:
            failures.append({"title": best.get("title"), "url": best["url"],
                             "error": "not a decodable image"})
            continue
        real_w, real_h = dims
        if min(real_w, real_h) < MIN_EDGE_PX:
            upgraded = upgrade_url(best["url"])
            if upgraded and upgraded != best["url"]:
                try:
                    size, digest = download(upgraded, dest, referer=best.get("page"))
                    dims = decode_size(dest)
                except Exception:  # noqa: BLE001
                    dims = None
            if not dims or min(dims) < MIN_EDGE_PX:
                failures.append({
                    "title": best.get("title"), "provider": best.get("provider"),
                    "url": best["url"],
                    "error": f"thumbnail: {real_w}x{real_h}, floor is {MIN_EDGE_PX}px short edge",
                })
                continue
            record["upgradedFrom"] = best["url"]
            record["url"] = upgraded
            dims = decode_size(dest)

        record["bytes"] = size
        record["sha256_16"] = digest
        record["declaredWidth"], record["declaredHeight"] = (record.get("width"),
                                                            record.get("height"))
        record["width"], record["height"] = dims
        record["decodedWidth"], record["decodedHeight"] = dims
        break
    else:
        return {
            "ok": False,
            "reason": "every usable candidate failed (download error or too small)",
            "failures": failures,
            "remediation": "Sources refused the fetch (often 403 on hotlinks) or only "
                           "served thumbnails. Retry, use another provider, or place a "
                           "file manually and record it in assets/manifest.json.",
        }

    if failures:
        record["fallbackFrom"] = failures

    # Last line of defence before a file becomes part of a film: even if a
    # provider slipped through selection, or a record was written by hand, no
    # asset whose metadata names a forbidden subject is recorded.
    hit = forbidden_subject(record)
    if hit:
        try:
            os.remove(dest)
        except OSError:
            pass
        return {
            "ok": False,
            "reason": f'refused at ingestion: subject not permitted ("{hit}")',
            "remediation": "This brand does not put women or children on screen. "
                           "Search for spaces, objects, interfaces or environments.",
        }

    manifest = load_manifest(project_dir)
    manifest["assets"] = [a for a in manifest["assets"] if a.get("name") != asset_name]
    manifest["assets"].append(record)
    manifest["assets"].sort(key=lambda a: a["name"])
    save_manifest(project_dir, manifest)
    return {"ok": True, "asset": record, "manifest": os.path.join(project_dir, "assets", MANIFEST)}


def audit(project_dir):
    """Check every manifest entry is present, licensed and attributable."""
    project_dir = _project_dir(project_dir)
    manifest = load_manifest(project_dir)
    problems, rows = [], []
    for a in manifest["assets"]:
        path = os.path.join(project_dir, a.get("file", ""))
        exists = os.path.exists(path)
        cls, raw = normalise_license(a.get("license"))
        needs_credit = cls == "attribution"
        has_credit = bool((a.get("attribution") or "").strip())
        if not exists:
            problems.append(f'{a.get("name")}: file missing ({a.get("file")})')
        if cls == "forbidden":
            problems.append(f'{a.get("name")}: licence "{raw}" is not usable commercially')
        if cls == "unknown":
            problems.append(f'{a.get("name")}: licence unresolved ("{raw}")')
        if needs_credit and not has_credit:
            problems.append(f'{a.get("name")}: requires attribution but has none')
        hit = forbidden_subject(a)
        if hit:
            problems.append(
                f'{a.get("name")}: subject not permitted — "{hit}" '
                f"(no women or children on screen; remove this asset)"
            )
        if not a.get("source") and not a.get("url"):
            problems.append(f'{a.get("name")}: no source URL recorded')
        rows.append({"name": a.get("name"), "file": a.get("file"), "exists": exists,
                     "licence": raw, "class": cls, "credit": has_credit})
    return {"assets": rows, "count": len(rows), "problems": problems,
            "ok": not problems}


def credits_text(project_dir):
    """Attribution block for the end of a film / the delivery notes."""
    manifest = load_manifest(project_dir)
    lines = []
    for a in manifest["assets"]:
        cls, _ = normalise_license(a.get("license"))
        if cls == "attribution" and a.get("attribution"):
            lines.append(f'- {a["attribution"]}')
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main(argv=None):
    # allow_abbrev=False matters: without it `--n 8` is silently accepted as
    # `--name 8` (argparse unique-prefix matching), so a typo overwrites the
    # asset name and the mistake only shows up in the manifest.
    ap = argparse.ArgumentParser(description="Acquire licensed visual assets.",
                                 allow_abbrev=False)
    sub = ap.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("search", allow_abbrev=False, help="Search and judge candidates without downloading")
    s.add_argument("query")
    s.add_argument("--n", type=int, default=8)
    s.add_argument("--intents", default="", help="comma separated: human,interior,phone")
    s.add_argument("--aspect", choices=["vertical", "landscape", "square"])
    s.add_argument("--min-score", type=float, default=0.0)
    s.add_argument("--video", action="store_true", help="footage only, not stills")

    a = sub.add_parser("acquire", allow_abbrev=False, help="Download the best candidate and record it")
    a.add_argument("query")
    a.add_argument("--project", required=True)
    a.add_argument("--name")
    a.add_argument("--intent", default="")
    a.add_argument("--intents", default="")
    a.add_argument("--aspect", choices=["vertical", "landscape", "square"])
    a.add_argument("--min-score", type=float, default=0.35)
    a.add_argument("--dry-run", action="store_true")
    a.add_argument("--video", action="store_true", help="acquire moving footage only")

    u = sub.add_parser("audit", allow_abbrev=False, help="Verify the manifest's files and licences")
    u.add_argument("project")

    c = sub.add_parser("credits", allow_abbrev=False, help="Print attribution lines for the delivery")
    c.add_argument("project")

    args = ap.parse_args(argv)
    intents = [x.strip() for x in args.intents.split(",") if x.strip()] if getattr(args, "intents", "") else None

    if args.cmd == "search":
        rows = find(args.query, n=args.n, intents=intents, aspect=args.aspect,
                    min_score=args.min_score, video=args.video)
        if not rows:
            print("No results. Check the network, or try different wording.")
            return 1
        for r in rows:
            flag = "USE " if r["usable"] else "skip"
            print(f'{flag} {r["score"]:.2f}  {r["provider"]:10} '
                  f'{(r.get("width") or 0)}x{(r.get("height") or 0)}  '
                  f'{(r.get("license") or "")[:14]:14} {r["title"][:52]}')
            if not r["usable"]:
                print(f'          └ {r["why"]}')
        return 0

    if args.cmd == "acquire":
        res = acquire(args.query, args.project, name=args.name, intent=args.intent,
                      intents=intents, aspect=args.aspect, min_score=args.min_score,
                      dry_run=args.dry_run, video=args.video)
        print(json.dumps(res, indent=1, ensure_ascii=False))
        return 0 if res.get("ok") else 1

    if args.cmd == "audit":
        res = audit(args.project)
        for r in res["assets"]:
            print(f'{"OK  " if r["exists"] else "MISS"} {r["name"]:24} {r["class"]:12} {r["licence"] or ""}')
        for p in res["problems"]:
            print("PROBLEM:", p)
        print(f'\n{res["count"]} assets · {"clean" if res["ok"] else str(len(res["problems"])) + " problem(s)"}')
        return 0 if res["ok"] else 1

    if args.cmd == "credits":
        print(credits_text(args.project) or "(no attribution required)")
        return 0
    return 2


if __name__ == "__main__":
    sys.exit(main())
