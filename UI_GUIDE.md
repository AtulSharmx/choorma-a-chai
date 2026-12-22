# Choorma à Chai: what the screens look like and how they flow

This describes the UI only (what people see and tap), not the code. It is the table-ordering demo (branch `table-demo`): customers order from their table, with no pickup, no home delivery and no token screen. There are three surfaces:

1. **Customer app** — on the customer's phone, opened from the QR code on their table. Address `/menu`.
2. **Dashboard** — on the counter laptop. Address `/admin`. Two logins: **Admin** (the owner) and **Staff** (the counter).
3. **Website** — the cafe's public page, for Google, Instagram and anyone who types the domain. Address `/`.

---

## Shared look and feel

- **Colours:** deep chai brown `#2A1E17` (text, sidebar, main buttons), light grey page `#F5F5F3`, white surfaces with thin lines between them instead of boxes and shadows. Turmeric `#E5A21A` only for new orders and alerts, steel blue `#4A6FA5` = preparing, leaf green `#2F8F5B` = ready / success. Logo green `#123A24` next to the logo (menu header, login panel, website) and for the Kulhad Club, with gold `#E5B94E`. The report chart is kulhad clay `#A4582A`, because blue, green and turmeric already mean an order's status.
- **Fonts:** Hind for all text, in three weights. Barlow Condensed (tall, narrow) only for big numbers: tokens, totals, today's numbers.
- A status is always shown as colour + words + icon, never colour alone. Minimum 14 px text and 44 px tap targets on a phone. The only "show" moments are the Kulhad Club card, the "+1 Kulhad earned!" popup and the gold ticket.
- **Motion:** short (under 0.3 seconds) and only when it explains something: sheets and dialogs slide or fade in and leave the same way, the "Add" button bounces once, an order slip glides to its next column. **One light haptic tap** when an order is placed (and the vibration of the ready alarm). Nothing moves when the device has animations turned off.
- **Questions and messages** use the app's own dialogs and messages, never the browser's grey boxes.

---

## 1. Customer app (phone)

No sign-up and no password. The customer types a name and phone only at checkout, and the phone remembers them for next time.

### How people arrive

- **One QR code per table.** Each printed card says: logo, **"Table 3"**, "Scan to order", the QR, the web address, and "Every Kulhad Starts A Conversation". It opens `/menu?table=3`.
- Scanning opens the **menu straight away**, past the website. The phone remembers the table while that browser tab stays open.
- The menu can also be opened without a table: from the website, or a link shared on Instagram or WhatsApp. Then it can be read but not ordered from.

### Menu screen (top to bottom)

1. **Green header (logo green, sticky):**
   - The kulhad icon, "Choorma à Chai", and under it a green dot **"Open · orders till 1:45 AM"** or a red dot **"Closed"**.
   - On the right, a round cream **profile button**. After the first order it shows the first letter of the customer's name; before that, a person icon. It gets a small gold gift badge when a free chai is waiting.
   - Next to it, a gold **kulhad count "3/7"** (only after the first served order). It opens My account.
2. **On the same green, one line that says where the order goes:** **"Table 3 · We'll bring your order here."** Without a table: "To order, scan the QR code on your table." When closed: "We're closed — ordering opens at 8:00 AM", and every Add button is greyed out.
3. **When the free chai is ready,** a gold strip: **"Your FREE Large Chai is ready. With this order, or on its own."** with **Add free**.
4. **Search box:** "Search chai, coffee, maggie…". Searching hides the tabs and shows only what matches; if nothing does, it says so and offers "See the whole menu".
5. **Category tabs** that scroll sideways and stick under the header: Choorma Special, Chai, Hot Coffee… The tab of the section on screen is underlined and stays in view. Tapping one scrolls to that section.
6. **Offer line** (slim, with a tag icon) when the owner has set one.
7. **Choorma Special:** two bigger photo cards side by side.
8. **All other items:** rows with a small square photo, the name and the price ("₹59", or "₹20 – ₹40" for chai sizes). On the right: **Add**, dark **"1 added"**, or "Sold out".
9. Small line at the bottom: "Photos are for reference only.", then quiet links: About the cafe (the website), Contact, Terms, Privacy, Refunds.
10. **Bottom of the screen (thumb reach):**
    - **Order tracker** (only while an order is live): a round status icon, **"Order #22"**, "Being prepared", and a dark **"Track ›"** button. When the order is ready it turns turmeric: **"Coming to your table"**. It updates live and opens the order screen.
    - **"View cart · 2 items … ₹80 ›"** below it once something is added.

While the menu loads, the page already has its shape (grey rows), so nothing jumps.

Prices, sold-out items and open/closed stay up to date by themselves while the menu or the checkout is open. The cart is shared between two tabs of the same phone.

### Item sheet (slides up from the bottom when an item is tapped)

- The photo across the top with a round ✕, then the name (and the price for one-size items).
- **Chai only:** a size picker with three buttons: **Small ₹20 / Medium ₹30 / Large ₹40** (Medium is chosen first).
- At the bottom, a − 1 + stepper next to a big dark button **"Add ₹30"**.
- It closes with ✕, a tap outside, or the phone's Back button. If ordering isn't possible, the button's place says why.
- At most 20 of one item and 30 different items per order; the sheet says so when the limit is reached.

### Checkout ("‹ Your order") — one long screen, top to bottom

**a) Items**
- Each line shows the name, its size and price under it ("Medium, ₹30"), a − / + stepper and the line's total. Going to 0 removes the line.
- If the free chai was added, it shows as its own line: "Elaichi Chai · Large, from Kulhad Club · ~~₹40~~ FREE".
- **"+ Add more items"** goes back to the menu. The name, number, note and offer are still there when the customer comes back.

**b) The table**
- From a table QR: one line, **"Table 3 · We'll bring your order here."** The table can't be changed by hand; scanning another table's QR switches it.
- Without a table: one line, **"To order, scan the QR code on your table."**

**c) Your details**
- Your name.
- Mobile number (opens the number keypad; letters can't be typed; +91 and spaces are fine). Both are remembered.
- **"+ Add a note for the kitchen"** opens a small text box ("e.g. less sugar, extra hot").

**d) "Offers"** — only one offer per order:
- **Kulhad Club** (gold, when the free chai is ready): "FREE Large Elaichi Chai. From Kulhad Club. Your card is complete." with **Add free**. After adding: "✓ Added to this order" and Remove. There is no flavour to choose.
- **Birthday** (in the birthday week): "₹50 off, it's your birthday week. On orders of ₹149 or more" with Apply.
- **"Have a coupon code?"** opens a code box and Apply.
  - Success: "✓ CHAI10 applied — ₹12 off" with Remove.
  - Failure: one red line, for example "This coupon needs an order of ₹100 or more." or "This coupon code is not valid."
- If the cart changes so that the offer no longer fits, it is taken off with "Offer removed: …". Losing the internet for a moment doesn't remove it.

**e) "Bill"** — Items ₹140; the free chai line "FREE"; Discount −₹12; then **Total** in large numbers.

**f) "Choose payment method"** (always last):
- Two choices: **Pay at counter** "Cash or UPI, when you leave", and **Pay with UPI** "Google Pay, PhonePe, Paytm…".
- Without Razorpay keys, the UPI card is greyed out with "Not available right now".
- For a free-chai-only order: "Nothing to pay. This one is on us."

**g) Sticky bottom button.**
- The label is **"Place order · ₹150"**, **"Pay ₹150 with UPI"** or **"Get my free chai"**.
- While something is missing, the button is greyed out and one bold line above it says what to fix, in this order: Your cart is empty → We're closed… → Scan the QR code on your table → Remove the sold-out item → Add your name → Add your phone number → Check your phone number (10 digits) → Checking your offer… → Getting UPI ready…. If UPI can't load, the line says so with **Try again**, and paying at the counter still works.
- If a price changed or something sold out in the meantime, the order is not placed: the checkout shows the new price or the sold-out item first.
- A double tap or a lost answer never makes two orders.

**Paying with UPI:**
- The Razorpay payment sheet is prepared while the form is being filled, so the final tap opens it instantly, with no "pop-up blocked".
- The sheet shows the cafe name and amount (and a "Test Mode" ribbon while testing), and lets the customer pay with a UPI app.
- The order reaches the counter only after the payment succeeds.
- If the internet drops right after paying, the checkout says "Payment received. Confirming…" and confirms by itself. If it still can't, it keeps a **Confirm my order** button, also after the page is closed and opened again.
- If the sheet is closed, the checkout shows: "Payment not finished, so the order was not placed. Tap the button to try again."

### Order screen (after placing) — the token screen on the phone

- **Huge "#22"** with "Table 3" under it (an old order without a table says "Your order number").
- **One sentence for the current stage:**
  - "We have your order. The kitchen will start it shortly."
  - "Your order is being prepared."
  - **"Ready! Coming to your table."**
  - "Served. Enjoy!"
  - Red: "This order was cancelled."
- **Progress steps:** round icons with labels: Received → Preparing → Served. While the order is ready, the last step reads "Coming to your table". Done steps get a brown tick; the current one is outlined in its colour.
- **"🔔 Notify me when it's ready"** (one outlined button, only on browsers that support push). After tapping: "✓ We'll send you a notification".
- "Turn on the sound for the ready alert" (only if the browser blocked sound).
- **"+1 Kulhad earned!" popup.** When the order is served and earns a kulhad (₹49 or more, one a day), a dark green popup appears over the screen:
  - A gold circle with a kulhad dropping in, **"+1 Kulhad earned!"**, and "4 of 7 collected. 3 more and a Large Chai is FREE."
  - A row of 7 small dots, the new one filling in gold.
  - A gold button **"See my card"** and a ✕ to close.
  - On the 7th kulhad it says **"Your FREE Large Chai is ready!"** with a gift, and the button is **"See my free chai"**.
  - "See my card" opens My account, where the new kulhad stamps into the card.
- On the 2nd or 3rd order: a small skippable card **"When's your birthday? A gift that week."** with Day and Month pickers, Save and Skip.
- **"Asha's order":**
  - The lines, any coupon or birthday line, the **Total**, and the note.
  - Under the total: "Pay at counter: cash or UPI, when you leave", "✓ Paid at counter" once served, "✓ Paid online", or "✓ Nothing to pay (Kulhad Club)".
- There is no cancel button: the customer asks the staff.
- Bottom: two buttons, **"Order something else"** (dark) and **"📞 Call cafe"** (outlined; opens the dialer).
- **Ready alarm:** if this screen is open when the order becomes Ready, a **full-screen green message** appears: ✓, **"#22 is ready — it's coming to Table 3."**, OK. It comes with 3 dings and a vibration, and closes by itself once the order is served.
- **Without internet** the screen says "Your order is safe" and opens by itself when the internet is back.

### Kulhad Club (the loyalty card) — the one eye-catching piece

- **Card** (dark green with gold): "Kulhad Club" and a big gold "3/7".
  - Below are 8 squares in 2 rows: 7 kulhad drawings and, in the 8th, a **gold "🎁 FREE"** square. Filled kulhads are terracotta with gold rims and steam; empty ones are dashed outlines.
  - Text: **"4 more kulhads, then a FREE Large Chai (worth ₹40)"**, plus small text "1 kulhad for each served order of ₹49 or more, one a day."
- **Close to the reward:** at 5 kulhads, gold text "Just 2 more to your FREE Large Chai". At 6, the 7th square glows gold and the text reads **"One more order = FREE Large Chai"**.
- **At 7 kulhads**, the card becomes a **gold ticket** with notched sides:
  - 🎁, then "Your Kulhad Club reward is ready" (or "Card complete!…" when it just happened).
  - Huge **"FREE"**, "1 Large Elaichi Chai", "~~₹40~~ ₹0".
  - A dark button **"Add my free chai"** and the line "Add it to any order, or order it on its own."
  - When it just unlocked, the ticket pops in once and a shine sweeps across it (nothing moves when the phone has animations turned off).
  - A push notification also arrives: "Your FREE Large Chai is ready! Add it to your next order."
- "Add my free chai" (or "Add free" on the menu strip) opens the checkout with the free Large chai already added.

### My account (profile button)

- "‹ My account".
- The first time, a box "Your mobile number" with a Continue button.
- After that, at the top: a big brown circle with the name's first letter, the **name** (as typed in the last order) in bold, the phone number under it, and a Change button.
- The **Kulhad Club card or ticket**.
- No birthday here (the birthday is asked only on the order screen).
- **Past orders:** rows like "#4 · 20 Nov, Table 2 · Served · ₹60 ›". Each opens its order screen.
- Messages when there's nothing yet: "No orders from this phone yet. Collect 7 kulhads (one per order of ₹49 or more) and get a FREE Large Chai…". Before the first order is served: "Your Kulhad Club card starts when your first order is served…".

### Push notifications the customer can get

- "#22 is ready — it's coming to Table 3."
- "Your FREE Large Chai is ready!"
- A birthday-week wish.
- Offer or festival messages sent by the owner.

All carry the cafe name and icon. On iPhone, push works only when the site is added to the Home Screen.

---

## 2. Dashboard (counter laptop, `/admin`)

### Login

The screen is split in two.

**Left half (logo green):**
- The large round logo.
- "Choorma à Chai" and, in gold, "Every Kulhad Starts A Conversation".
- A pill with a green dot: "Open for orders till 1:45 AM" (red dot when not taking orders).

**Right half (light grey):**
- **"Log in to the dashboard"**, with "Choose who is using this laptop, then enter that password."
- **Two role cards**, stacked; the chosen one gets a dark border and a tick:
  - **Staff** (receipt icon): "Live orders and sold-out items. Stays logged in all day."
  - **Admin** (shield icon): "Everything, plus prices, reports and settings. Logs out after 15 min idle."
- A password field labelled "Staff password" or "Admin password", with an **eye button** to show or hide it and a **"Caps Lock is on"** warning.
- A big dark button **"Log in as Staff"** or **"Log in as Admin"**.
- Under it, for Staff: "Forgot the staff password? The admin can set a new one in Settings, under Passwords."
- A wrong password shows a red line.
- The laptop remembers which card was chosen last.
- On a phone, the green half shrinks to a header strip above the form.

### First-time setup (shown once, same split design)

- **"Set up the dashboard"**: "Create the two logins for the cafe. You do this only once."
- **Three numbered steps:**
  1. **Setup code** — 8 letters and numbers shown in the terminal, typed in a big spaced-out box.
  2. **Admin password** — "For the owner: menu prices, reports, customers and settings."
  3. **Staff password** — "For the counter laptop: live orders and sold-out items."
- Live checks under the passwords: "○ At least 8 characters" turning into green "✓"; "✓ Different from the admin password".
- One eye button shows both passwords. The button is **"Create logins"**.
- Afterwards the login screen shows a green note: "Both logins are ready. Log in with one of them."

### Dashboard frame

- **Left sidebar** (dark brown, 256 px). One click anywhere that isn't a link or button opens or closes it; so does sliding it with a finger or the mouse, a two-finger swipe on a touchpad, or the ≡ button. Closed, it shows icons with tooltips. On a phone it opens over the page, and tapping outside or choosing a screen closes it:
  - Top: the small cafe icon with "Choorma à Chai / Dashboard".
  - **Service:** Live Orders (with a turmeric badge counting new orders), Order History.
  - **Manage:** Menu, Offers & Coupons, Customers, Notifications.
  - **Business:** Reports, Settings.
  - The active item is lighter.
  - Bottom: a round avatar with "A" or "S", the role name ("Admin · Logs out when idle" or "Staff · Counter laptop"), and a log-out icon.
- **Staff sees only** Live Orders and Menu (sold-out switches only, no prices).
- A **yellow bar at the very top** while Razorpay test keys are in use: "Test mode — no real payments."
- **Every screen** opens with a white header bar: the title on the left, that screen's controls on the right. The content sits on white sheets with thin borders.
- **"Saved", or why not,** shows in the bottom right corner, in view wherever the page is scrolled to. An error stays until it is closed.
- **Before anything is deleted or cancelled** a small dialog asks, with the exact action on the button ("Cancel order" / "Keep order").
- If a screen can't load, it says so with **Try again**.

### Live Orders (the main screen)

**Header:**
- "Live Orders" with the date next to it ("Tuesday, 22 December").
- On the right, the switch that changes the shop, with the state in words: **Accepting orders** (or red **Not accepting orders**).
- Next to it a **This laptop** button. It opens a small menu with Sound, Auto-print and a **Test print** button. If Sound or Auto-print is off, the button turns turmeric and says so ("Sound off").

**The day's numbers,** one line under the header:
- **Orders today**
- **Waiting or preparing**
- **Longest wait** (turns red with a warning icon at 10 minutes or more)
- **To collect (unpaid)** in ₹
- **Sales today** in ₹ — Admin only

**Banners** when needed:
- "Not accepting orders. Customers still see the menu…"
- "The browser blocked the order sound. Click here to turn it on."
- "No connection: new orders are not coming in. Trying again…"

**The board** has three columns, each under a dark brown rail with an icon, a title and a count: **New** (turmeric), **Preparing** (blue), **Ready** (green). The New rail also says "2 unopened"; clicking it jumps to the first one. An empty column says "No orders".

**Order slips** are **paper kitchen chits** hanging from the rail, with a torn zig-zag bottom edge. Each slip shows, top to bottom:
- A big **"#12"** and a dark **TABLE 3** tag (an old order without a table shows PICKUP or DELIVERY).
- The customer's name, the time, a turmeric **New** tag until someone opens the slip, and the wait ("4 min"), which goes **red at 10 minutes**.
- **Items** between dashed lines, in bold, with the quantity on the right: "Elaichi Chai M … ×2". A reward line shows "Elaichi Chai L FREE ×1".
- The note on a grey strip ("Note: less sugar") and the offer used ("Coupon CHAI10 −₹12" or "FREE Large Chai (Kulhad Club)").
- **How it is paid** — what the customer chose at checkout. There is nothing to tap:
  - Counter: "Pay at counter **₹150**", then "**Not paid yet.** Customer pays at the counter."
  - Paid online: "Paid online by UPI **₹150**", then "✓ **Paid.** Nothing to collect."
  - Free chai only: "FREE from Kulhad Club **₹0**", "✓ **Paid.** Nothing to collect."
  - A counter order counts as paid once staff marks it **Served**.
- **One big dark button for the next step only:** **Accept & print** (or **Accept** when auto-print is off) → **Mark ready** → **Served**. The slip glides to the next column at once; if the server can't save it, the slip goes back and a message says why.
- **Two small links at the bottom:** **Reprint** and **Cancel order**. Cancelling an online-paid order reminds staff to refund it in Razorpay.

**Unopened new orders** have a turmeric outline, and a ding repeats every 30 seconds until someone clicks the slip.

**Printing (Epson 80 mm thermal, automatic on Accept):**
- **Kitchen slip (KOT):**
  - "KITCHEN ORDER", then a huge **#12** with a boxed **TABLE 3** next to it.
  - The date and time.
  - Big bold items with size and quantity ("Elaichi Chai M ×2", "… L ×1 FREE"), and "NOTE: …".
  - The customer's name. **No prices, no logo.**
- It is the only slip.
- **Test print** prints a sample slip (a Table 3 order).

### Other dashboard screens (Admin)

- **Order History:**
  - Search by business day (date), token number, or any part of a phone number. A token or phone search without a day looks through all days.
  - A table: Token, When (with "Table 3" under the time), Customer, Items (with any note), Status, Total (with "Paid at counter / Paid online (UPI) / Not paid" and the offer used under it), and **Reprint**.
- **Menu:**
  - In the header: a search box ("Find an item"), **Add category** and **Add item**.
  - One sheet per category with **Reorder**, **Rename** and **Delete**. Reorder shows up/down arrows for that category until "Done".
  - Item rows: a small photo, the name, prices, an **Available / Sold out** switch, and **Edit**.
  - Items marked "to confirm" have a turmeric "To confirm" tag, and a line at the top counts them.
  - Edit opens a dialog: category, name, food type (optional), short description (optional), one price or S/M/L prices, the "to confirm" tick, photo (**Add / Replace / Remove**), then Save, Cancel or Delete item.
  - **Staff** sees only the names with the Available / Sold out switches.
- **Offers & Coupons:**
  - **Offer banner:** one line of text and **Save banner**. Leave it empty to hide it.
  - **Coupons:** Code, Offer, Min order, Last day, Used, Status (an on/off switch, or "Expired"), Edit, Delete.
  - Next to it, the form **Add a coupon** / **Edit COUPON10**: code, ₹ off or % off, how much, minimum order, last day (optional), "Customers can use it now". A code that already exists is refused instead of being overwritten.
- **Customers:**
  - Search by any part of the phone number (+91 and spaces are fine). Without a search, the latest 50 customers.
  - A table: Customer (name and phone), Served visits, Last order, Kulhad Club (seven dots and "3/7"), Birthday (Add / Change / Remove). When the reward is ready: **Give FREE Large Chai** (it asks first).
- **Notifications:**
  - "Send an offer or festival message", with how many phones it will reach.
  - A text box, and **"On their phone"**: a live preview of the notification.
  - **Send**, which asks first ("Send this to 23 phones?").
- **Reports:**
  - Today / This week / This month, with the dates in the header.
  - One line of numbers: Sales, Orders, Average order, Discounts given, Cancelled. Served orders only.
  - **Orders by hour:** a column chart from 8 AM. Pointing at a column (or moving to it with the keyboard) shows its number.
  - **How customers paid:** at the counter, or online by UPI.
  - **Best sellers:** a table with Item, Sold and Amount.

- **Settings** — one sheet with a section for each, each with its own Save:
  - Cafe info: name, phone, address, latitude and longitude (the website's map links point there).
  - Hours: opens (8:00 AM or later, because the business day starts at 8), closes, last order, optional weekly off day. Times that would leave no time to order, take orders while closed, or run ordering past 8:00 AM are refused.
  - Birthday offer: ₹ off, minimum order.
  - **Tables:** how many tables have a QR code (1 to 50, default 2), **Save tables**, and "Open the printable QR codes ↗". That page shows the link Table 1's code opens, a **Print** button, and one card per table, each on its own page (logo, **"Table 3"**, "Scan to order", the QR and the address).
  - **Kulhad Club reward:** which chai is the free Large one (default Elaichi Chai).
  - **Passwords:** a new staff password and a new admin password, with "Show passwords".

---

## 3. Website (`/`, the cafe's public page)

A plain, fast page, phone first. Everything on it comes from Settings and the menu.

- **First screen, dark logo green, fills the whole screen:** the logo; "Choorma à Chai" in gold; the tagline **"Every Kulhad Starts A Conversation"** large in white; "Kulhad chai, choorma, coffee, shakes and snacks in Sector-69, Gurugram."; the status (green dot "Open · orders till 1:45 AM", or a hollow dot "Closed." with the reason); the owner's offer text if there is one; a gold **Order now** and **Call the cafe**; a small gold arrow at the bottom that scrolls down (it moves gently, and stays still when the phone has animations turned off). On a phone: logo on top, text below, centred, buttons full width. On a laptop: text on the left, logo large on the right.
- **Slim bar:** comes up right after the first screen, then stays stuck to the top: small icon and "Choorma à Chai" on the left, a gold **Order now** on the right, a thin gold line under it.
- **Choorma Special:** heading centred, two photo cards side by side (stacked on a phone), each with name, price and an **Order** button that opens the menu with that item's sheet open. A sold-out item shows "Sold out" instead.
- **On the menu:** rows like a printed menu: "Chai ······ from ₹20 ›", with the first few items under each. Tapping a row opens the menu at that category. On a laptop the row turns white and the arrow moves a little on hover.
- **Kulhad Club:** the same dark green card as in the app: 7 kulhads and a gold FREE place, "7 kulhads, then a Large Elaichi Chai is free (worth ₹40).", and a gold **See my card** button. This is the only place with kulhad icons.
- **Order from your table:** "Scan and order" (scan the QR on your table, we bring it to you) and "Pay when you leave" (at the counter by cash or UPI, plus UPI on the phone when the Razorpay keys are set).
- **Find us:** "8 AM to 2 AM", last order time, the address, **Get directions**, **View on map** (both free Google Maps links) and **Call**.
- **Footer, brown, four columns (stacked on a phone):** icon, name and tagline; address, phone and hours; Menu, My stamp card, Instagram; Terms, Privacy, Refunds, Contact. Bottom line: "© 2026 Choorma à Chai · Photos are for reference only."
- **When the cafe is closed:** Order now and Order say **See the menu**.
- **`/contact`, `/terms`, `/privacy`, `/refund`:** simple text pages with the cafe name and an **Order now** button on top.
- **Unknown addresses:** "This page doesn't exist", with **See the menu** and **Go to the website**.
- There is no link to the dashboard anywhere on the website.

---

## 4. The whole journey, end to end

**At a table**
1. Scans the QR on table 3 → menu, with "Table 3" in the header.
2. Adds items → "View cart".
3. The checkout shows **Table 3**. Types name and phone, sees the bill → **Place order · ₹150** (one light haptic tap).
4. Phone shows **#12** with "Table 3"; back on the menu, the order tracker card sits at the bottom. On the laptop a new slip with a turmeric outline rings in the **New** column, with **TABLE 3** and "Pay at counter ₹150. Not paid yet.".
5. Staff taps **Accept & print** → the kitchen slip prints with TABLE 3 → the customer's steps move to Preparing.
6. Staff taps **Mark ready**:
   - The customer's phone shows the full-screen green "#12 is ready — it's coming to Table 3." with dings (and a push).
   - The tracker card on the menu turns turmeric: "Coming to your table".
7. Staff brings the order to table 3 and taps **Served**, which also counts it as paid. The phone shows "Served. Enjoy!" and the **"+1 Kulhad earned!" popup** → "See my card" opens My account with the new kulhad stamping in.
8. The customer pays at the counter when leaving (cash or UPI), or has already paid with UPI.

**Without a table** (menu opened from the website or a shared link): the menu can be browsed, but the checkout says **"To order, scan the QR code on your table."** and the order button stays greyed out with "Scan the QR code on your table" above it.

**Free chai**
- The 7th kulhad lands → the popup says "Your FREE Large Chai is ready!" (and a push) → My account shows the gold "FREE" ticket → the menu shows a gold strip and a profile badge.
- **Add my free chai** → the checkout already has "Elaichi Chai (Large) ~~₹40~~ FREE" → **Get my free chai** (a ₹0 order), or the customer adds more items.
- On the laptop the slip reads "Elaichi Chai L FREE ×1" and "FREE from Kulhad Club ₹0. Paid.". The card starts again at 0.
