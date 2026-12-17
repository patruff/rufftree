# Ruff Family Archive

[Explore the tree](https://family.patgpt.us/) · [Find a cousin](https://family.patgpt.us/cousins.html) · [See the graph](https://family.patgpt.us/graph.html)

Search for a name to center the tree on that person. Select a card to open another branch. The cousins page follows Patrick’s parents to their siblings and then to each recorded child. Empty branches are gaps in our information.

## Suggest a correction

If you have archive access, [submit a private note](https://github.com/patruff/rufftree-records/issues/new?template=family-note.yml). Include the person, their connection to someone already shown and how you know. The website is public. Keep personal records, dates, photos and contact information out of this repository and its public issues.

## Maintain the tree

The private family records repository holds the source documents and the working tree. Use its export tool to generate [family_tree.json](family_tree.json) here. Only visible people, their names, IDs and mutual relationships belong in this file. Parent links represent family connections, including stepfamilies. A missing link can reflect incomplete information or a private profile.

Run these checks in this checkout with Python 3.9 or later.

```sh
python3 validate_tree.py --cousins
python3 -m unittest test_site
python3 build_site.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [the local website](http://127.0.0.1:8000/). Review the change to every name and connection before pushing.

## Publishing

The [AWS workflow](.github/workflows/publish-family.yml) publishes the six files in the validated build on main. CloudFront serves the new site from a dedicated private S3 origin. The role uses GitHub OIDC, restricted to the public repository’s main branch and these six object keys. The deployment variables are `RUFFTREE_BUCKET` and `RUFFTREE_PUBLISH_ROLE`. Both [infrastructure templates](infra/) run in us-east-1. The [GitHub Pages mirror](https://patruff.github.io/rufftree/) receives the same build.

The website uses a local copy of vis-network 9.1.13 under its [MIT license](vis-LICENSE.txt). It does not query Drive, the voice service or any external index. The older Fly.io voice app continues independently. Its index is separate and can be stale. Drive sync, automatic public submissions and legacy issue processing are archived in [.github/legacy-workflows](.github/legacy-workflows). [Previous setup notes](legacy/previous-setup.md) describe the older system.

Moving the original directory files to private storage does not remove old Git history or prior public copies.
