# Running the film and studio

Use Node.js 20.19+ on the 20.x line or Node.js 22.12+ with npm. From the source folder run `npm ci`, then `npm run build` and `npm run preview`. Open the printed address to watch the film, or append `studio.html` to edit it. On Windows, `start.bat` opens the development server and `studio.bat` builds and serves the studio. Run `npm test` to check a source checkout.

## Make a film

1. Edit the opening question and producer subtitle. Add one to ten photos with dates and short notes. Review both cards and the closing line.
2. Preview the film and its ending. Drafts live in this browser's local storage (IndexedDB) for the current site and port. Keep your original photos separately.
3. Choose **导出网站** and confirm the export. The studio downloads a ZIP with your photos, story and the files needed to play them. Export requires a production build. Anyone with the ZIP or access to the published site can retrieve the photos and text.
4. Extract the ZIP and serve its contents together with a static web server. The folder containing `index.html` can be a subdirectory. Use HTTPS or localhost for optional hand tracking. Keep the credits and licence files with the film.

To publish the sample film **with** the studio, serve the contents of `dist/` instead. If you change the project or host it elsewhere, update the source links and sharing metadata in the HTML files. Make the corresponding source for your version available to its users.

## Exporting a source snapshot

This is separate from the studio ZIP. To check a source tree before sharing, create a local UTF-8 `.local/private-terms.txt` with one case-insensitive term per line. Use `/pattern/` for a regular expression. Keep the file private. Run `node tools/export-public.js <empty-directory>`. The command checks the selected source files before copying them and omits the local terms file and repository history.
