# Bills Checklist

Phone-first household bill checklist. It is a static site (`index.html`, `styles.css`, `app.js`) with no build step and no backend, so it can be hosted from the repository root.

Live site: https://dirtman96.github.io/bills-checklist/

Bills and paid ticks live only in this browser's `localStorage` (`bills-checklist.v1`). Nothing is uploaded. The page starts empty.

## Use it

Open `index.html`. Add bills, tap the circle when one is paid, and filter by who handles it. **Reset for new month** clears paid ticks for the current month and keeps the bills. The month name in the header follows the phone's calendar.

**Try demo data** loads five obviously fake bills (for example “Example Rent”) so the layout can be previewed. `sample.html` opens the same fake list through the import link.

On an iPhone Home Screen app, storage is separate from Safari and the icon does not keep a `#import=` hash. Copy the private link, then use **Import bills** and choose Replace or Merge.

**Sign in** emails a link. Copy that Sign in link (press and hold, Copy Link) and paste it in the app — opening it goes to Safari, which does not share storage with the Home Screen app. The paste box is on the sign-in sheet even if a new email cannot be sent. Only invited household members can sync; everyone else can still keep a list on the phone.

## Share a list

**Share list** builds a link to the current bills. Paid ticks are not included. On a phone it uses the system share sheet; otherwise it copies the link.

```
https://host/path/#import=<base64url>
```

`<base64url>` is the UTF-8 JSON text, base64url-encoded (RFC 4648 §5) with trailing `=` stripped. The app’s JSON has no extra whitespace and these fields, in this order:

```json
[{"bill":"Example Rent","amount":1500,"due":"1st","payFrom":"Example joint account","who":"Joint","category":"Housing"}]
```

| Field | Meaning |
| --- | --- |
| `bill` | Name |
| `amount` | Number, Canadian dollars |
| `due` | Free text such as `1st`, `~16th`, `Biweekly Tue` |
| `payFrom` | Free text for the account it is paid from |
| `who` | `Brody`, `Catherine`, `Joint`, or `""` |
| `category` | `Housing`, `Utilities`, `Insurance`, `Vehicle`, `Debt`, `Subscriptions`, `Kids`, `Pets`, or `Other` |

The fragment is never sent to the host. On open, the page asks **Load N bills onto this device?** and then removes the fragment with `history.replaceState`. Decoding accepts missing padding, `-`/`_` (and standard `+`/`/`), and reads the bytes as UTF-8 with `TextDecoder`.

A share link contains names, amounts, due text, and pay-from text. Leave real account numbers out of pay-from if the link might be forwarded.

Amounts are shown as `$1,234.56`.

## Every-2-weeks bills (v12)

A bill set to *Every 2 weeks* with a real date shows one row per payment this month, each with its own tick. Signed-in
households keep those ticks in `bill_occurrence_paid` (SQL files are in `../sql/`). A bill can also have an *Ends on*
date, after which it leaves the list, totals and calendar. Run `node tests/dates.test.mjs` for the date helper tests.
