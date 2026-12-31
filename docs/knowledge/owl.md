# The owl, the mouse and their texts

- **Everything the model writes must be in the language of the page.** The model may answer in English on a Russian page: translate the answer, and drop it if it is still in another language. (#70)
- **Ratings belong to generated lines, not to statistics.** A rated line leaves the page at once, whatever the rating. (#70)
- **Thin lines, rings and speckles break in pixel art.** Draw with solid shapes, and use the generators in `app/art/tools/`, never the scene in `index.html`. (by hand)
- **Browsers cache sounds.** After replacing a file raise its version: `owlHootVersion`, `mouseSqueakVersion` or `propSoundVersion`. (by hand)
- **Check the names of species through Wikidata.** Different species share a name in Russian: compare the Latin name (property P225). Pause between requests, Wikipedia answers 429 to frequent ones. (by hand)
