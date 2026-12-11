# Owner steps

Things only the repo owner can do. The code and workflows are ready; these steps need your npm and GitHub accounts.

## 1. Claim the npm name with a placeholder

Trusted publishing can only be linked to a package that already exists, so publish a `0.0.1` placeholder by hand once.

1. In an empty temporary folder, create `package.json` with `name` `knowtheway`, `version` `0.0.1`, `license` `MIT`.
2. Add a `README.md` that says "coming soon".
3. Run `npm publish --access public` while logged in to your npm account.

Do this from the empty folder, not from this repo.

## 2. Link the trusted publisher on npm

On npmjs.com, open the `knowtheway` package, then Settings, then Trusted Publisher, and choose GitHub Actions:

- Organization or user: `ashhadrasool`
- Repository: `knowtheway`
- Workflow filename: `release.yml`
- Environment: leave empty

No npm token is stored anywhere. The workflow needs npm 11.5.1 or newer and Node 22.14 or newer; it already installs a matching npm.

## 3. Enable GitHub Pages

In the repo, go to Settings, then Pages, and set Source to "GitHub Actions". The `Demo site` workflow then publishes the example app at `https://ashhadrasool.github.io/knowtheway/` on every push to `main`.

## 4. Check for adopter names, then make the repo public

Before switching the repo to public, search the whole history and tree for the names of any private apps you integrated with:

```bash
git grep -i -e "<name one>" -e "<name two>" $(git rev-list --all)
```

It must print nothing. Also check commit messages with `git log --all -i --grep "<name>"`. If anything shows up, remove it before going public.

## 5. First release

1. Merge the work into `main`. The `Release` workflow opens a "Version packages" pull request that bumps `knowtheway` to `0.1.0`.
2. Merge that pull request. The workflow publishes `0.1.0` with provenance and creates the git tag and GitHub release.
