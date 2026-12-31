# One button, every screen size, and a look of its own

Status: the owner asked for a responsive interface, guided by a design skill, and for one of
Close chat and Start over to go. The choices below were made by the assistant.

**Later the same day:** change 4, the new look, was taken out again, because the owner found it
uglier than the old one. Changes 1 to 3 stay.

The skill: `frontend-design`, from Anthropic's official Claude Code plugins.

## Found, at 320 to 1440 pixels wide

- On a phone, the two buttons take a row of their own: the header is 121 px of a 568 px screen.
- On a phone held sideways (667 x 375), the conversation gets 125 px.
- On the same screen, the file chooser is half below the edge.
- On a computer, the page is a plain column with nothing that says what it is for.

## Changes

1. **One button.** Close chat goes; Start over stays, because it is there in every step. In
   Vietnamese it becomes "Làm lại", which fits beside the title. The privacy words follow.
2. **Header in one row** from 320 px wide.
3. **Short screens** (500 px high or less): thinner header and message area, the four suggested
   questions in one row, a lower job description box and file chooser.
4. **Look: an editor's desk.** A CV is a document that gets marked up. Warm paper, dark ink, one
   red-pen colour, serif headings, numbered points in red, rewritten lines highlighted. On a wide
   screen the column is a sheet on a darker desk. A short slide for the review cards, off for
   people who ask for less motion.

## Approaches

1. **Only fix the sizes.** Small, but the page stays as plain as before.
2. **Fix the sizes and restyle with CSS (picked).** Same structure and behaviour. The colours are
   named in `frontend/src/index.css`, so they can be changed in one place.
3. **Two columns on a computer,** review left and chat right. Better use of width, but it changes
   how the chat scrolls and needs a second layout to test.

## Limits

- No font is downloaded: a font from another company would get the visitor's IP address, and a
  font of our own makes a phone load more. Headings use a serif that the device already has.
- No new words on the page, and no change to what the server does.
