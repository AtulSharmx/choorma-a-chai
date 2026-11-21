# Choorma à Chai: what the screens look like and how they flow

This describes the UI only (what people see and tap), not the code. It is the table-ordering demo (branch `table-demo`): customers order from their table, with no pickup, no home delivery and no token screen. There are three surfaces:

1. **Customer app** — on the customer's phone, opened from the QR code on their table. Address `/menu`.
2. **Dashboard** — on the counter laptop. Address `/admin`. Two logins: **Admin** (the owner) and **Staff** (the counter).
3. **Website** — the cafe's public page, for Google, Instagram and anyone who types the domain. Address `/`.

---

## Shared look and feel

- **Colours:** deep chai brown `#2A1E17` (text, sidebar, main buttons), light grey page `#F5F5F3`, white cards. Turmeric `#E5A21A` only for new orders and alerts, steel blue `#4A6FA5` = preparing, leaf green `#2F8F5B` = ready / success. Logo green `#123A24` with gold `#E5B94E` only for branding: the login panel and the Kulhad Club card.
- **Fonts:** Hind for all text. Barlow Condensed (tall, narrow) only for big numbers: tokens, totals, today's numbers.
- A status is always shown as colour + words + icon, never colour alone. Minimum 14 px text and 44 px tap targets. Calm, no decoration. The only "show" moments are the Kulhad Club card, the "+1 Kulhad earned!" popup and the gold ticket.
- **Motion (customer side):** small and smooth — things slide up a little as they arrive, the "Add" pill bounces once, the token number lands softly, taps feel pressed. **One light haptic tap** when an order is placed (and the vibration of the ready alarm). Nothing moves when the phone has animations turned off.

---

## 1. Customer app (phone)

No sign-up and no password. The customer types a name and phone only at checkout, and the phone remembers them for next time.

### How people arrive

- **One QR code per table.** Each printed card says: logo, **"Table 3"**, "Scan to order", the QR, the web address, and "Every Kulhad Starts A Conversation". It opens `/menu?table=3`.
- Scanning opens the **menu straight away**, past the website. The phone remembers the table while that browser tab stays open.
- The menu can also be opened without a table: from the website, or a link shared on Instagram or WhatsApp. Then the checkout asks for the table.

### Menu screen (top to bottom)

1. **Sticky header:**
   - Small round cafe icon, then "Choorma à Chai" with a pill under it: green dot **"Open · orders till 1:45 AM"**, or red **"Closed"**. Under that, a brown **"Table 3"** pill when the table is known.
   - On the right, a round **profile button**. After the first order it shows the first letter of the customer's name in white on brown (like Google's account circle); before that, a person icon. It gets a small gold gift badge when a free chai is waiting.
   - Next to it, a dark green **kulhad chip "3/7"** that shows Kulhad Club progress (only after the first served order). It opens My account.
2. **Search box:** "Search chai, coffee, maggie…".
3. **Category chips** in a row that scrolls sideways and sticks under the header: Choorma Special, Chai, Hot Coffee, Cold Coffee, Mojito, Shakes, Burger, Sandwich, Fries, Pasta, Wraps, Maggie. Tapping one scrolls to that section.
4. **Strips** (slim, only when they apply):
   - Red, when closed: **"We're closed — ordering opens at 8:00 AM"**. The menu stays visible but every Add button is greyed out.
   - Dark green with a gold gift, when the free chai is ready: **"Your FREE Large Chai is ready — Add it to this order, or get it on its own"** with a gold **Add free** button.
   - White with a brown left edge: the owner's offer text, for example "This week: 10% off with code CHAI10".
5. **Choorma Special:** two bigger cards side by side (photo, name, price, an "Add" pill).
6. **All other items:** compact rows with a small square photo on the left, the name, and the price ("₹59", or "₹20 – ₹40" for chai sizes). On the right is a pill: **Add**, or dark **"1 added"** (it bounces once when the count changes), or "Sold out". Every item has a real-looking photo matched to its name (free Unsplash photos, e.g. chai being poured into kulhads for Elaichi Chai, a milky tea with ginger for Adrak Chai, an Oreo shake with cookies on top). Only the two Choorma items show a neutral kulhad placeholder until the owner adds real photos.
7. Small line at the bottom: "Photos are for reference only.", then quiet links: About the cafe (the website), Contact, Terms, Privacy, Refunds.
8. **Bottom of the screen (thumb reach):**
   - **Order tracker card** (only while an order is live): a white rounded card with a soft shadow. On the left a round status icon (clock, flame, tick), in the middle **"Order #22"** and "Being prepared" (or "Received · starting soon"), and on the right a dark **"Track ›"** pill. When the order is ready the whole card turns turmeric: **"Coming to your table"**. It slides up when it appears, updates live, and opens the order screen.
   - **"View cart" bar** below it once something is added: **"View cart · 2 items … ₹60"**.

### Item sheet (slides up from the bottom when an item is tapped)

- Title and a close ✕, with the photo for non-chai items.
- **Chai only:** a size picker with three cards: **Small ₹20 / Medium ₹30 / Large ₹40**.
- **Quantity:** a stepper ( − 1 + ).
- A big dark button **"Add to cart ₹30"**. The sheet slides up from the bottom.

### Checkout ("‹ Your order") — one long screen, top to bottom

**a) Items**
- Each line shows the name with its size ("Elaichi Chai (Medium)"), the price, and a − / + stepper. Going to 0 removes the line.
- If the free chai was added, it shows as its own line: "Elaichi Chai (Large) ~~₹40~~ FREE" with a gold "Kulhad Club" tag.
- **"+ Add more items"** goes back to the menu.

**b) The table**
- From a table QR: one line, **"Table 3"**. The table can't be changed by hand; scanning another table's QR switches it.
- Without a table: one line, **"To order, scan the QR code on your table."**

**c) "Your details"**
- Your name.
- Mobile number (opens the number keypad; letters can't be typed). Both are remembered.
- An outlined **"+ Add a note for the kitchen"** button that opens a small text box ("e.g. less sugar, extra hot").

**d) "Offers"** — only one offer per order:
- **Kulhad Club card** (gold border, when the free chai is ready): "FREE Large Elaichi Chai from Kulhad Club, ~~₹40~~ ₹0" with **Add free**. After adding: "✓ Added to this order" and Remove. There is no flavour to choose.
- **Birthday card** (in the birthday week): "Birthday week: ₹50 off on ₹149 or more" with Apply.
- An outlined **"Have a coupon code? ›"** button. It opens a code box and Apply.
  - Success: "✓ CHAI10 applied — ₹12 off" with Remove.
  - Failure: one red line, for example "This coupon needs an order of ₹100 or more." or "This coupon code is not valid."
- If the cart changes so that the offer no longer fits, it is taken off with "Offer removed: …".

**e) "Bill"** — Items ₹140; the free chai line "FREE"; Discount −₹12; then **Total** in large numbers.

**f) "Choose payment method"** (always last):
- Two radio cards: **Pay at counter** "Cash or UPI, when you leave", and **Pay with UPI** "Google Pay, PhonePe, Paytm…".
- Without Razorpay keys, the UPI card is greyed out with "Not available right now".
- For a free-chai-only order: "Nothing to pay. This one is on us."

**g) Sticky bottom button.**
- The label is **"Place order · ₹150"**, **"Pay ₹150 with UPI"** or **"Get my free chai"**.
- While something is missing, the button is greyed out and one bold line above it says what to fix, in this order: Your cart is empty → We're closed… → Scan the QR code on your table → Remove the sold-out item → Add your name → Add your phone number → Check your phone number (10 digits) → Checking your offer… → Getting UPI ready….

**Paying with UPI:**
- The Razorpay payment sheet is prepared while the form is being filled, so the final tap opens it instantly, with no "pop-up blocked".
- The sheet shows the cafe name and amount (and a "Test Mode" ribbon while testing), and lets the customer pay with a UPI app.
- The order reaches the counter only after the payment succeeds.
- If the sheet is closed, the checkout shows: "Payment not finished, so the order was not placed. Tap the button to try again."

### Order screen (after placing) — the token screen on the phone

- **Huge "#22"** with "Table 3" under it (an old order without a table says "Your order number").
- **One sentence for the current stage:**
  - "We have your order. The kitchen will start it shortly."
  - "Your order is being prepared."
  - Turmeric box: **"Ready! Coming to your table."**
  - "Served. Enjoy!"
  - Red: "This order was cancelled."
- **Progress steps:** round icons with labels: Received → Preparing → Served. While the order is ready, the last step reads "Coming to your table". Done steps get a brown tick; the current one is coloured (turmeric, then blue, then green).
- **"🔔 Notify me when it's ready"** (one outlined button, only on browsers that support push). After tapping: "✓ We'll send you a notification".
- "Turn on the sound for the ready alert" (only if the browser blocked sound).
- **"+1 Kulhad earned!" popup.** When the order is served and earns a kulhad (₹49 or more, one a day), a dark green popup appears over the screen:
  - A gold circle with a kulhad dropping in, **"+1 Kulhad earned!"**, and "4 of 7 collected. 3 more and a Large Chai is FREE."
  - A row of 7 small dots, the new one filling in gold.
  - A gold button **"See my card"** and a ✕ to close.
  - On the 7th kulhad it says **"Your FREE Large Chai is ready!"** with a gift, and the button is **"See my free chai"**.
  - "See my card" opens My account, where the new kulhad stamps into the card.
- On the 2nd or 3rd order: a small skippable card **"When's your birthday? A gift that week."** with Day and Month pickers, Save and Skip.
- **Bill card "Asha's order":**
  - The lines, any coupon or birthday line, and the note.
  - The bottom line is "Pay at counter (cash or UPI, when you leave) ₹150", "Paid at counter ₹150" once served, "Paid ✓ online ₹150", or "Nothing to pay (Kulhad Club) ₹0".
- There is no cancel button: the customer asks the staff.
- Bottom: two buttons, **"Order something else"** (dark) and **"📞 Call cafe"** (outlined; opens the dialer).
- **Ready alarm:** if this screen is open when the order becomes Ready, a **full-screen green message** appears: ✓, **"#22 is ready — it's coming to Table 3."**, OK. It comes with 3 dings and a vibration.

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
- After that, a **profile card** at the top: a big brown circle with the name's first letter, the **name** (as typed in the last order) in bold, the phone number under it, and a Change button.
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
  - **Staff** (receipt icon): "Live orders, payments and sold-out items. Stays logged in all day."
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
  3. **Staff password** — "For the counter laptop: live orders, payments and sold-out items."
- Live checks under the passwords: "○ At least 8 characters" turning into green "✓"; "✓ Different from the admin password".
- One eye button shows both passwords. The button is **"Create logins"**.
- Afterwards the login screen shows a green note: "Both logins are ready. Log in with one of them."

### Dashboard frame

- **Left sidebar** (dark brown, 256 px). One click anywhere that isn't a link or button opens or closes it; so does sliding it with a finger or the mouse, a two-finger swipe on a touchpad, or the ≡ button. Closed, it shows icons with tooltips. On a phone it opens over the page, and tapping outside or choosing a screen closes it:
  - Top: the small cafe icon with "Choorma à Chai / Dashboard".
  - **Service:** Live Orders (with a turmeric badge counting new orders), Order History.
  - **Manage:** Menu, Offers & Coupons, Customers, Notifications.
  - **Business:** Reports, Settings.
  - The active item is lighter, with a white bar on its left edge.
  - Bottom: a round avatar with "A" or "S", the role name ("Admin · Logs out when idle" or "Staff · Counter laptop"), and a log-out icon.
- **Staff sees only** Live Orders and Menu (sold-out switches only, no prices).
- A **yellow bar at the very top** while Razorpay test keys are in use: "Test mode — no real payments."
- **Every screen** opens with a white header bar: the title on the left, that screen's controls on the right. The content sits in white cards with thin borders.

### Live Orders (the main screen)

**Header:**
- "Live Orders" with the date under it ("Friday, 30 October") on the left.
- On the right, the switch that changes the shop, with the state in words: **Accepting orders** (or red **Not accepting orders**).
- Next to them a **This laptop** button. It opens a small menu with Sound, Auto-print and a 🖨 **Test print** button. If Sound or Auto-print is off, the button turns turmeric and says so ("Sound off").

**Red or turmeric banners** when needed:
- "Not accepting orders. Customers still see the menu…"
- "The browser blocked the order sound. Click here to turn it on."
- "Connection problem — trying again…"

**"Today" strip:** one white strip split into boxes with big numbers:
- **Orders today**
- **Waiting or preparing**
- **Longest wait** (turns red with a warning icon at 10 minutes or more)
- **To collect (unpaid)** in ₹
- **Sales today** in ₹ — Admin only

**The board** has three columns. Each starts with a dark "rail" with a coloured top edge, an icon, a title and a count:
- **New** (turmeric)
- **Preparing** (blue)
- **Ready** (green)
- An empty column says "No orders".

**Order slips** are styled as **paper kitchen chits** pinned to the rail: a little metal pin at the top and a torn zig-zag bottom edge. Each slip shows, top to bottom:
- A big **"#12"** and a timer pill "⏱ 4 min", which goes **red at 10 minutes**.
- A big **TABLE 3** tag (an old order without a table shows PICKUP or DELIVERY), plus a turmeric **NEW** tag until someone opens the slip.
- **Unopened new orders** are cream with a turmeric outline, and a ding repeats every 30 seconds until someone clicks the slip.
- **Items** between dashed lines, in large bold text: "Elaichi Chai M ×2". A reward line shows "Elaichi Chai L ×1 FREE".
- "Note: less sugar", then the name and time ("Asha · 9:14 pm"), and the offer used in green ("Coupon CHAI10 −₹12" or "FREE Large Chai (Kulhad Club)").
- **Payment box** — shows what the customer chose at checkout and whether it's paid. There is nothing to tap:
  - Counter: "Pay at counter **₹150**", then a turmeric chip **"⏱ Not paid yet"** and "Customer pays at the counter."
  - Paid online: a green box "Paid online by UPI **₹150**", a green chip **"✓ Paid"**, "Nothing to collect."
  - Free chai only: "FREE from Kulhad Club ₹0", **"✓ Paid"**.
  - A counter order counts as paid once staff marks it **Served**.
- **One big dark button for the next step only:** **Accept & print** (or **Accept** when auto-print is off) → **Mark ready** → **Served**.
- **Two small links at the bottom:**
  - **Reprint**.
  - **Cancel order**. It asks for confirmation. Cancelling an online-paid order reminds staff to refund it in Razorpay.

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
  - A search card: business day (date), token number, or phone ("e.g. 43210").
  - A table: Token, When (with "Table 3" under the time), Customer, Items (with any note), Total (with "Paid at counter / Paid online (UPI) / Free (Kulhad Club) / Not paid" and the offer used), Status (Served, Cancelled…), and a **Reprint** button.
- **Menu:**
  - A search box ("Find an item…"), **Add category**, and one card per category with Rename and **Add item**.
  - Item rows: a small photo, the name, prices, an **Available / Sold out** switch, and **Edit**.
  - Items marked "to confirm" are highlighted in turmeric with a "To confirm" tag.
  - Edit opens a dialog: category, name, food type (optional), short description (optional), one price or S/M/L prices, photo (**Add / Replace / Remove**), then Save, Cancel or Delete item.
  - **Staff** sees only the names with the Available / Sold out switches.
- **Offers & Coupons:**
  - **Offer banner:** a text box ("Shown as a slim strip at the top of the customer menu. Leave empty to hide it.") and **Save banner**.
  - **Add a coupon:** code, flat ₹ or % off, minimum order, last day, active.
  - **Coupons table:** Code, Offer, Min order, Last day, Status (an on/off switch), Used, Actions (Edit, Delete).
- **Customers:**
  - Search by phone ("e.g. 98765").
  - One card per customer: name and phone, Visits (and the last visit date), **Kulhad Club 3/7 kulhads** (or "· FREE Large Chai ready"), and Birthday.
  - Buttons: **Give FREE Large Chai** (with a confirm), Add / Change birthday, Remove birthday.
- **Notifications:**
  - "Send an offer or festival message", with how many phones it will reach.
  - A text box ("e.g. Happy Diwali! Kesar Chai L for ₹40 today only.") with a **live preview** that looks like a phone notification (the cafe icon, "Choorma à Chai" and the text).
  - **Send notification**, which asks "Send this to 23 phones?".
- **Reports:**
  - A Today / This week / This month toggle, and a note "business days run 8 AM to 8 AM · served orders only".
  - Number tiles: Sales, Orders, Average order, Discounts given, Cancelled.
  - Bar charts:
    - **How customers paid:** At the counter, Online (UPI).
    - **Best sellers.**
    - **Busiest hours**, from 8 AM to 7 AM.
- **Settings** — one card each, each with its own Save:
  - Cafe info: name, phone, address, latitude and longitude (the website's map links point there).
  - Hours: opens, closes, last order, optional weekly off day.
  - Birthday offer: ₹ off, minimum order.
  - **Tables:** how many tables have a QR code (1 to 50, default 4), **Save tables**, and "Open the printable QR codes ↗". That page shows the link Table 1's code opens, a **Print** button, and one card per table, each on its own page (logo, **"Table 3"**, "Scan to order", the QR and the address).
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
3. The checkout shows **Table 3** · Change. Types name and phone, sees the bill → **Place order · ₹150** (one light haptic tap).
4. Phone shows **#12** with "Table 3"; back on the menu, the order tracker card sits at the bottom. On the laptop a new cream slip rings in the **New** column, with **TABLE 3** and "Pay at counter ₹150 · ⏱ Not paid yet".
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
- On the laptop the slip reads "Elaichi Chai L ×1 FREE" and "FREE from Kulhad Club ₹0 · ✓ Paid". The card starts again at 0.
