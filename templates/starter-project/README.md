# Starter project

A minimal, valid project you can copy instead of scaffolding:

```bash
cp -r templates/starter-project projects/my-film
# edit projects/my-film/plan.json, add audio, then:
npm run analyze -- my-film && npm run align -- my-film && npm run preflight -- my-film
```

Or just run `npm run new -- my-film`, which does the same thing and sets the
format for you.
