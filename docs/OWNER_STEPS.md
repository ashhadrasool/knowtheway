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

## 3. Let Actions open pull requests

In the repo, go to Settings, then Actions, then General, then Workflow permissions, and tick "Allow GitHub Actions to create and approve pull requests". The changesets "Version packages" pull request needs it.

Pull requests opened with the default `GITHUB_TOKEN` do not trigger other workflows, so CI does not run on that pull request automatically. Push an empty commit to its branch, or close and reopen it, to run CI before merging.

## 4. Enable GitHub Pages

In the repo, go to Settings, then Pages, and set Source to "GitHub Actions". Pages on a private repo needs a paid GitHub plan, so either do this step after making the repo public (step 5) or accept the plan requirement. The `Demo site` workflow then publishes the example app at `https://ashhadrasool.github.io/knowtheway/` on every push to `main`.

## 5. Check for adopter names, then make the repo public

Before switching the repo to public, search the whole history and tree for the names of any private apps you integrated with:

```bash
git grep -i -e "<name one>" -e "<name two>" $(git rev-list --all)
```

It must print nothing. Also check commit messages with `git log --all -i --grep "<name>"`. If anything shows up, remove it before going public.

## 6. First release

1. Merge the work into `main`. The `Release` workflow opens a "Version packages" pull request that bumps `knowtheway` to `0.1.0`.
2. Merge that pull request. The workflow publishes `0.1.0` with provenance and creates the git tag and GitHub release.
