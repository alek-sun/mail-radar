# Interface

## Layout

- **Try the longest real content at 390 and 320 px.** Long addresses, model names, account names and German or Russian words have pushed "Undo" and other controls off the screen. Let the text shrink or wrap, never the control. (#25, #88, #103)
- **Break words only where they would really collide.** A blanket `overflow-wrap` split ordinary words that used to fit into the free gap. (#103)
- **A new button in a compact row must not add a second line.** Compare the height of the row with and without it at 1440, 1100 and 390 px, with every optional part present. (#57)
- **Page through all the values of a changing title.** A month name that wraps in some months makes the grid jump; try 12 months in Russian, French and Dutch. (#106)
- **Leave a margin around container query thresholds.** The calendar box is 362 px wide on a desktop, so a rule at 360 px did not apply where it was meant to. (#106)
- **Never cut a counter or an icon in half.** In a narrow strip either the whole badge fits or it is hidden. Give icons `flex-shrink: 0`. (#88, #93)
- **Clamped text can hide what you want to show.** A search match below the fourth line of a summary is invisible: check that the match is on screen, not only that it exists. (#105)

## Controls

- **A button must not take the place of the one just pressed.** When a control disappears, the next one slides under the pointer and gets the second click. Keep the place reserved or ignore the second click. (#44, #106)
- **After the pressed row disappears, move focus to its neighbour.** Focus on the first row with `preventScroll` can be off screen, and repeated Enter then acts on rows nobody sees. (#25)
- **Calling `focus()` cancels a smooth scroll.** Scroll to the element again after focusing it. (#93)
- **Two bubbles or notices can overlap on a phone.** A reply of the mouse covered the owl's rating buttons, so a tap rated the wrong text. Check with everything visible at once. (#70)
- **An error goes away when its cause does.** If a state is fixed by itself or by a retry, clear the message it left. (#78)
- **A message may name only a button that is on the page now.** Refresh the state that draws the button before you show the message. (#81)
- **"Undo" covers everything the action did, retries included.** After a partly failed action and "Try again", one Undo must return all the letters. (#44)
- **Bind a handler by id or data attribute, not by a shared style class.** The theme switch stopped working: `querySelector('.menu-theme')` now finds the auto-refresh row, which borrowed the class and stands first. (#107)

## Styles

- **`main` is zoomed by the text size setting.** Divide `clientX` and `getBoundingClientRect()` by the zoom for elements inside `main`; keep popovers outside it, in `body`. (by hand)
- **"Mono" sets the font size of every button with a very specific rule.** To override it, add `:root` and double the class. (by hand)
- **The general `header` rule adds a margin and wrapping to every `<header>`.** Reset both in nested headers. (by hand)
- **Chrome ignores the `scale` property on an SVG group while a CSS `transform` animation runs on it.** Scale a wrapper without its own animation, like `.owl-size`. (by hand)
- **An invisible click or touch area can take a neighbour's taps.** On tablets the areas of wrapped card actions covered the promo code, so a tap on the code deleted the letter. Check with `elementFromPoint` what each point hits, at 621–1024 px too. Above `.progress-bar::after`, a clickable element needs a `z-index`. (#107)
