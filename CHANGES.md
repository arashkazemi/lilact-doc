# Changes

## 0.4.4

- **From the app to its code:** with Lilact 1.7.1, the [inspector](README.md#your-app) has two buttons for a component. *Open its code* shows what it returns, and *Open where it is used* the place that it is written in, beside the app and at the right line.
- **The console of a [live example](README.md#live-examples):** ` ```tsx live console ` shows below the result what the example writes to the console. In the editor, *Code* and *Console* beside *Live* choose what the readers see.
- [*Packages*](README.md#the-packages) asks before one is removed, and tells that the list is the one of the `package.json`. If `node_modules` is only a link to another folder, nothing is changed: npm would take the link away, and everything in it would be missing.
- `npm run try`, for working on lilact-doc itself: its packages are a real part of the sample project now. Before, removing or adding one took all of them away until the next start.
- A title of an example can have the words `live`, `fixed` and `hide`.

## 0.4.3

- The button for the [inspector](README.md#your-app) also works if the bundle of your app was made without `--hot`. The inspector wasn't beside it then, and only a message came.

## 0.4.2

- **[Beginning a project](README.md#beginning-a-project):** in an empty folder, `--edit` asks what the project begins with: a small app, only documentation, or a template. That can be a public repository of GitHub, GitLab or Codeberg, or a folder in it, a package of npm, or a folder of your computer. You see what is in it before something is written, and nothing of it runs before you install its packages. With `--files`, that is a button. `--template owner/repo` chooses it in the command line.
- **[*Source*](README.md#the-source) shows the code beside the page**, at the right line. With `--edit`, it can be changed there, also without `--files`. In a published site, it is loaded from the public repository on GitHub, and otherwise the button is a link as before.
- **[The code editor](README.md#all-the-files-of-the-project) offers what can come next** while you write, or by <kbd>Ctrl</kbd> <kbd>Space</kbd>: names, components and their props, imports, tags, attributes and styles. What isn't imported yet is imported with it.
- **[The packages of npm](README.md#the-packages)** can be added, updated and removed beside the page, with `--files`. It uses the package manager of the project.
- *Docs* and *App* are beside each other now, and the one that is shown is marked. It was one button, and its name could be taken for either.
- While your app is shown, a button opens the [inspector](https://arashkazemi.github.io/lilact/#the-inspector) of Lilact in it.
- The state of saving and *Edit* / *Done* are at the right end of the bar.

## 0.4.1

- **Live examples with a click:** in `--edit`, an open code in JSX or TypeScript has the button *Live*, that lets it run in the page, or makes it a usual code again. *Live example* is also right after *Code* in the menu of `/`, and in *Turn into*, where it was missing. A new one takes the language of the other examples in the text.
- The button *App* / *Docs* is at the left of the top bar, beside the name and the version, and the search is in the center. If you have a `Header.jsx` of your own, its search stays where it is.
- The dialogs and the search come up smoothly, and the menus and the lists open from where they belong to. Who has asked the system for less motion sees none of it.
- Turning a code into a code doesn't remove the signs at the beginning of its lines anymore, like the `#` of a comment.
- `npm run try`, for working on lilact-doc itself: its copy of the sample project follows the original. What you have changed in it stays.

## 0.4.0

- **[For search engines](README.md#for-search-engines):** with the address of the site, in the option `url` or by `--url`, there is a `sitemap.xml`, and each page has its canonical address. The links that are shared also show the description of the page. The workflow of `--github` tells the address by itself. If you have an older one, remove it and run the command again.
- **[For AI tools](README.md#for-ai-tools):** each page is also there as Markdown, with a list of them in `llms.txt`, and all of them together in `llms-full.txt`. `llms: false` leaves them out.
- If the page is drawn again just after the caret was moved by a key, the caret stays at its new place. In rare cases, the next letter was written where it was before.
- The editor is made of smaller parts inside. Nothing of its use is changed.

## 0.3.11

- A click isn't lost anymore if the page is drawn again while the button of the mouse is pressed. In `--edit`, *Accept* and *Refuse* of a proposal, the links and the menus could need a second click when a file was changed at that moment.
- The proposals that wait in a page stay as they are when the assistant makes another one.

## 0.3.10

- **`npx lilact-doc --github`** writes a workflow that puts the site on GitHub Pages after every push. See [Publishing it](README.md#publishing-it).
- The sample project has no page about themes anymore.

## 0.3.9

- On a phone, the list of the pages could slide away for a moment while a page was opened.

## 0.3.8

- If a file for the live examples couldn't be loaded once, no example of the page ran until it was opened again. Now it is tried again, and the examples tell it if a file really can't be loaded.
- The tests in WebKit no longer depend on when the service worker of the pages begins.

## 0.3.7

**The app keeps its state.** After a change, *App* only takes what is new:

- With `lilact-bundler --watch --hot` (Lilact 1.5.1), the components of the changed file are replaced, and what you have typed or opened in the app stays.
- A style is replaced without loading the page, with every bundler.
- A page without a bundler, with `<script type="text/jsx">`, does the same.

**Others**

- A click had no effect if the same text was changed somewhere else at this moment.
- In Safari, an error came into the console while writing, as it can give the place of the caret from before a redraw.
- In codes, a division after a bracket, like `(a + b) / 2`, was taken for the beginning of a pattern, and what followed had the color of a text.
- The tests for Firefox and WebKit expected the words of Chrome for some errors.

## 0.3.6

**All the files of a project can be changed in the page**, with `npx lilact-doc --edit --files`:

- The code, the styles and the other texts open at the side of the page, with colors, line numbers, new files, renaming and removing. The page and its live examples take every change over without being loaded again.
- A file with a mistake isn't saved, and its line is marked. You can save it anyway.
- The templates of the pages are drawn while you write them, before anything is saved, and your own copy is made by itself. Mistakes are shown with their line, also in a template that never comes to an end.
- *App* in the top bar shows the page of the project itself, and *Docs* its documentation again. If there is none yet, it tells what is needed. It is loaded again after bundling. It is found by itself, or is given by the new option `app`, also as the address of another server.
- The bundler of the project runs beside it, if there is a script like `watch`, or the new option `bundler`. The page shows what it says.
- It is a switch of its own, as who can change code can run it. Files with secrets, what git ignores, `.git` and `node_modules` can't be opened, and nothing can be read without the token.

**The token expires after two hours.** The page asks for a new one when you stop typing, and can print it in the command line. What is written in the meantime is saved then. `--token-time 8h` gives another time, and `never` none.

**Links can be opened while you write.** Point at one, or put the caret in it, and a bar shows where it leads. <kbd>Ctrl</kbd> and a click, or <kbd>Alt Enter</kbd>, opens it at once: a page of the site in the same window, and others in a new tab. `DocEditor` has `onOpenLink` for this.

**Others**

- The buttons beside a text were partly over the list of the pages, or outside of the window, unless the window was wide.
- The menu *More* was behind the assistant.
- An open text no longer takes the focus away from somebody who writes to the assistant.
- An open text stays open if the file is changed somewhere else in the same block, and the caret stays at its place in it.
- With the assistant open on a middle-sized screen, the list of the pages could not be reached.
- After a conflict of two texts, the other text could be lost if the file was changed once more before you had decided.

## 0.3.5

**The assistant does what you ask, and not more.** This is checked by the page for every step, and doesn't depend on the model:

- If you name something, it can only propose texts for this. For anything else it asks you: *Allow*, *Allow everything*, or *No*.
- It can use its tools 30 times for one request, and `actions` in the options changes it. Before, it was 80 steps, with any number of actions in each of them.
- It has clearer rules: to do only what is asked, to answer a question without proposing anything, to change as little as possible, and to read only what is needed. It also knows the name and the description of the project from the beginning.
- Less is sent. Of the tests and other files, it only gets the places around a name and not the whole file. What it has read for a request isn't sent again with the next one. Files like `.env`, and what looks like a key or a password in the code, are left out.
- Below each answer you see how much of your project was sent, and what.
- `guardTools`, `mentionedIn`, `rulesFor` and `LIMITS` are new in `lilact-doc/assistant`.

## 0.3.4

- **Formulas can be filled in without LaTeX.** A fraction, a root, a sum and the other parts have fields with their names, and a matrix is a small table with buttons for its rows, columns and brackets. What is empty is a box in the result, and every part of the result can be pressed to change it.
- The buttons beside a block were too low for the headings, in all browsers, and not in the middle for notes, codes and formulas. A line has them now too.

**Saving is stronger.** All of this was found by letting random persons write, undo, move, paste and change the page while answers got lost, the server ended and the files were changed by others:

- If you opened a second comment of a file while the first was still being saved, the first could be put back as it was. This was also the case if the file was changed somewhere else at that moment. Every text is now saved with the one that it was written on, and the two are joined.
- A click on another text could be without an effect while the last one was being saved.
- After a lost answer, it is sent again by itself. Before, "Kept here until the server is back" stayed until you wrote something, and "Kept in this browser" could stay after everything was saved.
- What was sent before an answer was lost is also known after the page is opened again. Before, your own text could then be shown as a conflict.
- A page that is opened while the server is away is still a page of `--edit`. What you write in it is sent when the server is back.
- Undo takes back your changes, and not the ones that came from somewhere else in the meantime.

**Others**

- A heading without a text stopped the search of the whole site.
- A table that is inserted by `/` stopped the editor with an error.
- If the page isn't allowed to copy, like in some frames, the button beside a code selects the code instead.

## 0.3.3

**Please update if you use `--edit`, or the editor with a folder.**

- **A file could be removed by mistake.** If something was written and taken back while it was still being saved, the page asked for removing the file. For the code it was refused, and the page told *Not saved* forever, also after starting again. A Markdown page could really be removed. Now a file is only removed if you remove its page. A browser where this has happened goes on by itself.
- **The changes of two projects are kept apart.** What waited in the browser for one project was sent to the next one that was opened at the same address, like `http://localhost:4400`.
- If a file can't be written, the other ones don't wait for it anymore. The status tells which one it is and why, and its change can be forgotten.
- If the answers of the server are lost more than once, no false *Changed at two places* comes from it.
- Moving a page removes the older file only if the new one is written.

## 0.3.2

- **Moving blocks loses nothing anymore.** If a line of `---` came to the beginning of a page, like after moving the first heading of a README, all until the next `---` was taken for the properties of the page and disappeared. Two lists or two codes that come beside each other also stay two.
- **Much more help for formulas.** Signs are found by their meaning, like "less or equal". Tab goes to the next empty place, brackets close by themselves, matrices get rows and columns by a button, mistakes are told in plain words and can often be corrected by a button, and there are whole formulas to begin with. Formulas of LaTeX papers can be pasted.
- **Saving needs a token** that only the command line shows, with `--edit`. The address that it shows has it already. A new one can be printed from the page.
- The first page is shown as the README is. The name of the project isn't added as a title anymore, so write it there, like `# My project`.
- The live examples didn't run in Safari since 0.3.0.
- "required" is only shown for a parameter if the code or its comment tells its type, as otherwise nobody knows it.
- A function with a second name, like `export const createElement = createComponent`, takes the descriptions of its parameters from the first one. Names like `aria-label` can be described, and a description can come after a tag that is alone, like `@class`.
- The drawn signs were missing in the list that comes after `\`.

## 0.3.1

- An example needs no imports for the hooks and for what your package exports, and the inside of a component is enough, like `const [n, set] = useState(0); return <b>{n}</b>`. Many READMEs are written like this.
- The names with `#` in the `imports` of a `package.json` work in the examples.
- An error in a component tells its line too. A library that is missing is told by its name.
- The components of a package that is made for React are always given React's elements, so an example without an import of `react` works too.
- Some libraries that need React as soon as they are loaded failed now and then.
- `export default memo(forwardRef(Button))` is documented as the component `Button`.
- A long address doesn't make a page wider than a phone.
- `--check` doesn't call an import wrong anymore, if its name is exported but isn't in the documentation.
- The installation is 4 MB smaller. The needed part of KaTeX is inside lilact-doc now, instead of the whole package. Formulas work as before.

## 0.3.0

- **An assistant**, while you are editing. It works with OpenRouter, or with any other address that understands the same requests, also on your own computer. It reads the pages and the code, tries its examples, and proposes texts at their places in the page. You accept, edit or refuse each of them. It runs only in the page: closing it ends everything, and the server never sees the key.
- **What isn't described or is wrong** is in a list in the editor, and `npx lilact-doc --check` shows it in the command line. It fails if something is wrong.
- While the site can be edited, you go from page to page without loading them again.
- `checkDoc`, and `createTools`, `runAssistant` and `applyProposal` of `lilact-doc/assistant`, for other programs.
- Safer: while the site can be edited, the live examples run in closed frames, the scripts in the Markdown files don't run, and other sites can't show the pages in a frame or load the files of the project.

## 0.2.0

- **An editor.** `npx lilact-doc --edit` opens the site for writing. The pages and the comments of the code are edited in the finished page, and are saved into their files.
- With the option `editor`, the published site can be edited too, also without a connection.
- The editor is a component for other programs: `DocEditor` and `DocView` of `lilact-doc/editor`. `createIndex` gives the pages, their sections and the entries as data.
- On small screens, the menu has the sections of the current page.
- Fixed: a long menu couldn't be scrolled to its end on phones, a list inside a task had the wrong place, HTML in a code that isn't finished could stop the site from being made, and so could a link with a single `%`.

## 0.1.1

- The live examples have an address of their own, so a router works in them.
- A library in `libraries` can also take the place of Lilact, or of the package that is documented. Then they aren't copied twice.
- The components are recognized in more of the packages that only have their types, like `React.ForwardRefExoticComponent`.

## 0.1.0

The first version. It reads the code and the Markdown files of a project, and writes a site for them.
