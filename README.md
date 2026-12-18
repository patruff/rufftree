# Ruff Family Archive

[Welcome and voice guide](https://patgpt.us/) · [Irish Family](https://family.patgpt.us/irish-family.html) · [Explore the tree](https://patgpt.us/index.html#patrick) · [Find a cousin](https://family.patgpt.us/cousins.html) · [See the graph](https://family.patgpt.us/graph.html)

Search for a name to center the tree on that person. Select a card to open another branch. The cousins page follows Patrick’s parents to their siblings and then to each recorded child. Empty branches are gaps in our information.

## Share a story or correct a detail

On the [welcome page](https://family.patgpt.us/), choose **Share a story** or **Correct a detail**. Enter the storyteller’s name and, if helpful, their connection to the family. Choose **Tell it by voice** or type. For a correction, include what you heard and what you remember differently. You can also select **Correct this detail** in an archive match.

Use **Polish wording** for an optional second draft. Check names, dates and uncertainty. Select **Review**, then read the draft or play it aloud. **Confirm and save** records the approved text, the supplied name and the time. The app keeps no audio recording. Anyone with the family login can retrieve the entry. A shared login cannot verify a storyteller’s name.

The receipt shows progress for the private repository, Drive and family search. Choose **Next storyteller** to clear the form and start a fresh conversation while the copies finish. A correction stays alongside the earlier record. Changes to the family tree still need review.

## Contact the archive keeper

If you have archive access, [submit a private note](https://github.com/patruff/rufftree-records/issues/new?template=family-note.yml). Include the person, their connection to someone already shown and how you know. This repository is public even though the AWS website requires a shared login. Keep personal records, dates, photos and contact information out of this repository and its public issues.

## Maintain the tree

The private family records repository holds the source documents and the working tree. Use its export tool to generate [family_tree.json](family_tree.json) here. Only visible people, their names, IDs and mutual relationships belong in this file. Parent links represent family connections, including stepfamilies. A missing link can reflect incomplete information or a private profile.

Run these checks in this checkout with Python 3.9 or later.

```sh
python3 validate_tree.py --cousins
python3 -m unittest test_site
node --test test_voice.js
python3 build_site.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [the local website](http://127.0.0.1:8000/). Review the change to every name and connection before pushing.

## Website and voice

The [family site](https://patgpt.us/) and [original address](https://family.patgpt.us/) use the same AWS distribution. Both require a shared HTTPS login checked on every request. The www address redirects browser visits to the same path on patgpt.us. [GitHub Pages](https://patruff.github.io/rufftree/) directs visitors to the sign-in page. **The public Git repository and its history are still readable.** This is a casual family login. Keep personal documents, health records, API keys and passwords out of this project.

Play greeting uses speech synthesis on the device. A suggested question or the text field can start a voice reply without requesting microphone access. Start talking explicitly requests the microphone. Mute pauses its audio and End session stops the tracks and closes the WebRTC connection. A browser session ends after three minutes. WebRTC carries audio directly to OpenAI. The server authenticates the initial offer and returns an SDP answer. The guide uses a read-only MCP tool to search stories, obituaries and family health history before answering. Names, nicknames and details of an event can all be useful. Expand **Archive matches** below an answer to see the relevant passages and sources. The three suggested questions have local fallback answers if the voice service is unavailable.

The browser connects OpenAI Realtime function calls to the authenticated MCP route on this site. Google File Search receives search terms. The server combines matching documents with a separate index of reviewed passages and family contributions published by the private records repository. The shared site can show these passages. Published sources can be opened from the results. Family reports can differ from published accounts. Private source files, credentials and the search index stay out of this public repository. To contribute a story, use the [shared stories folder](https://github.com/patruff/rufftree-records/tree/main/records/shared) if you have access.

## Publishing

The [AWS workflow](.github/workflows/publish-family.yml) publishes only the eleven files in the validated build on main. The publishing role uses GitHub OIDC, restricted to the repository’s main branch and those S3 object keys. The deployment variables are `RUFFTREE_BUCKET` and `RUFFTREE_PUBLISH_ROLE`. The [CloudFormation templates](infra/) run in us-east-1. The website stack takes the existing zone, host, login digest and signed Lambda URL domain. Preserve the current parameter values on updates. The voice service and instructions for credential rotation are maintained in the private archive.

For a local preview open [the welcome page](http://127.0.0.1:8000/welcome.html). A static server supports local browsing and the sample answers. Only the deployed host has voice credentials and an authenticated signaling route.

The tree uses a local copy of vis-network 9.1.13 under its [MIT license](vis-LICENSE.txt). The older Fly.io voice app and Drive sync are independent of this service. [Previous setup notes](legacy/previous-setup.md) describe that system.
