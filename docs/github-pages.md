# GitHub Pages deployment

The production build uses the project base path `/community-navigate/`. It generates `dist/index.html` and a real `dist/<slug>/index.html` for each valid package under `public/communities/`. GitHub Pages can serve a direct community URL or refresh as a directory index. Assets and client data load under the project base. The app continues to handle search, routing and geolocation in the browser. [Vite GitHub Pages instructions](https://vite.dev/guide/static-deploy.html#github-pages).

| Page | URL |
| --- | --- |
| Homepage | [ak-innovation-aspirant.github.io/community-navigate/](https://ak-innovation-aspirant.github.io/community-navigate/) |
| Sterling | [ak-innovation-aspirant.github.io/community-navigate/sterling-villa-grande/](https://ak-innovation-aspirant.github.io/community-navigate/sterling-villa-grande/) |
| Future communities | `/community-navigate/<community-slug>/` |

Adding a package generates its entry page on the next build. The optional build-time `VITE_DEFAULT_COMMUNITY` selects the homepage package. Without it, the alphabetically first package is used.

## Review before publishing

The Pages workflow uploads `dist/` only. This includes the built app and everything in `public/`, including complete downloadable community bundles. The approved source image, research exhibits, reconstruction pipeline and project documentation are part of the public source release. They are outside the Pages artifact. Review the staging list separately from the deployment artifact.

- Publication rights are confirmed for the current Sterling image, research and geographic bundle. Unverified approaches are marked provisional and the field-verified arrival layer and signage registry are empty.
- Keep future resident details, survey notes, identifiable photographs, GPS traces, gate operating details and site-restricted geometry out of `public/` and public Git history unless expressly cleared for that use.
- The app links to the dataset credits and downloads. The bundled source record offers the derived Sterling database under ODbL 1.0 and includes OSM, Overture and Google Open Buildings credits. The standalone direct Google research subset is in the public source release. [Software and data licences](../DATA-LICENSE.md), [Sterling credits and downloads](../public/communities/sterling-villa-grande/SOURCES.md).
- Stage intentional files by path. Use `git status --short --untracked-files=all` and `git diff --cached --name-only` to inspect what will be published. Check caches, credentials, raw downloads and research outputs for unintended contents before staging them. The ignore rules protect common local paths and file types. They cannot remove files already recorded in Git history.

## Verify and publish

1. Activate the development environment and use `npm ci --include=dev`, `npm test`, `npx playwright install chromium` and `npm run test:mobile`. The mobile command builds the production site before opening it at the Pages prefix locally. Use `npm run preview` and open `http://localhost:4173/community-navigate/sterling-villa-grande/` if you want to inspect the generated site separately.
2. **Settings → Pages → Source** for `AK-Innovation-Aspirant/community-navigate` is already set to **GitHub Actions**.
3. Commit the reviewed files and push to `main` when ready to publish. The [Pages workflow](../.github/workflows/pages.yml) installs from the lockfile, runs the Node tests, explicitly builds the app, and runs Chromium against that production output before uploading `dist/`. The build job can read Pages configuration. The dependent deploy job can write Pages deployments and request an OIDC token. Check the Actions run for the deployment URL. [GitHub custom Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
4. Verify the homepage and a direct visit and refresh to Sterling on the published HTTPS site. Confirm route preview and GPS permission handling on a handset before printing a QR.

Generate a QR PNG for the published community URL:

```sh
npm run qr -- "https://ak-innovation-aspirant.github.io/community-navigate/sterling-villa-grande/" sterling-test-qr.png
```
