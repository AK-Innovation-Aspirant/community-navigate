# Community Navigate

Community Navigate is a mobile-first routing pilot for private communities. The Sterling Villa Grande app offers villa search, route previews, browser GPS and a simulator. Routes end at provisional road approaches.

## Run locally

From the repository root in WSL or another Linux environment:

```sh
conda env create --file environment.yml  # first setup only
conda activate community-navigate
npm ci --include=dev                    # first install or lockfile change
npm run dev
```

Open [the local community directory](http://localhost:5173/) or go directly to [the Sterling map](http://localhost:5173/sterling-villa-grande/). Live GPS uses browser permission and requires HTTPS or localhost. See [setup and validation](docs/navigation-poc.md) and the [field-testing checklist](docs/field-testing.md).

## Architecture and data

The browser loads checked-in JSON and GeoJSON under `public/communities/`. React handles navigation state, MapLibre draws the map, and the routing and GPS logic run on the device. [Architecture and worked calculations](docs/architecture.md).

The offline pipeline combines the [original Sterling schematic](data/sterling.png), OSM roads and selected Overture and OSM footprints. The PNG is used by the reconstruction experiments. The app loads the exported community bundle, so a checkout can build and run without fetching upstream datasets. [Research and reproduction steps](research/README.md), [technical feasibility report](docs/technical-feasibility.md).

## Deployment and licences

The Pages workflow tests and builds the app, then uploads `dist/`. The public repository includes the source layout and research. The Pages artifact contains the built app and community bundles. [GitHub Pages deployment and QR generation](docs/github-pages.md).

Project software is [MIT licensed](LICENSE). Geographic database rights, upstream attribution and permission for the original image are covered separately in [software and data licences](DATA-LICENSE.md). [Sterling credits and downloads](public/communities/sterling-villa-grande/SOURCES.md).
