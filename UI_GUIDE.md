# Choorma à Chai — what the screens look like and how they flow

This describes the UI only (what people see and tap), not the code. There are four surfaces:

1. **Customer app** — on the customer's phone, opened from the QR code. Address `/menu`.
2. **Dashboard** — on the counter laptop. Address `/admin`. Two logins: **Admin** (the owner) and **Staff** (the counter).
3. **Token screen** — a TV, tablet or old phone near the counter. Address `/screen`.
4. **Website** — the cafe's public page, for Google, Instagram and anyone who types the domain. Address `/`.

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

- **One QR code everywhere:** on every table, on the NFC tags, on posters in nearby PGs and buildings, and as a link shared on Instagram or WhatsApp. The printed card says: logo, **"Scan to order"**, "Pickup at the counter or home delivery within 500 m", the QR, the web address, and "Every Kulhad Starts A Conversation".
- Scanning opens the **menu straight away**, at `/menu`, past the website.
- Pickup or delivery is chosen later, in the checkout.

### Menu screen (top to bottom)

1. **Sticky header:**
   - Small round cafe icon, then "Choorma à Chai" with a pill under it: green dot **"Open · orders till 1:45 AM"**, or red **"Closed"**.
   - On the right, a round **profile button**. After the first order it shows the first letter of the customer's name in white on brown (like Google's account circle); before that, a person icon. It gets a small gold gift badge when a free chai is waiting.
   - Next to it, a dark green **kulhad chip "3/7"** that shows Kulhad Club progress (only after the first collected order). It opens My account.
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
   - **Order tracker card** (only while an order is live): a white rounded card with a soft shadow. On the left a round status icon (clock, flame, scooter), in the middle **"Order #22"** and "Being prepared" (or "Received · starting soon", "On the way to you"), and on the right a dark **"Track ›"** pill. When the order is ready the whole card turns turmeric: **"READY — collect at the counter"**. It slides up when it appears, updates live, and opens the order screen.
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

**b) "How do you want it?"** Two big radio cards: **Pickup at counter** and **Home delivery** ("Within 500 m"). Delivery is greyed out when delivery is switched off or past its cut-off time. Choosing **Home delivery** shows:
- The minimum order ("Minimum order for delivery is ₹79. Add ₹19 more."), or a nudge "Add ₹9 more for free delivery" with a green progress bar, or "✓ Free delivery".
- **Location box.** It opens with a big dark button **"Use my current location"** and the line "We deliver within 500 m of the cafe. Your phone's GPS checks it." Tapping Home delivery starts the check straight away. It reads the real GPS for up to 10 seconds ("Finding you… accurate to ±40 m so far") and then shows one of:
  - ✅ "You're 322 m from the cafe. We deliver here." with "GPS accurate to ±12 m." and a "Check again" link.
  - ❌ Red: "You're 1.4 km from the cafe. We deliver only within 500 m." with buttons **Switch to pickup / Call cafe / Check again**. Delivery can't be ordered.
  - ⚠️ "Your location isn't exact yet (±350 m). Turn on GPS or go near a window, then check again."
  - 🚫 Location blocked: how to allow it (lock icon → Permissions → Location → Allow), plus "Check again".
  - In the last two cases the customer can still order by typing the address ("The cafe will call you to confirm").
- **Address fields:** Building / PG name, Flat / room number, Landmark (optional). They are remembered for next time.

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

**e) "Bill"** — Items ₹140; the free chai line "FREE"; Delivery FREE / ₹20; Discount −₹12; then **Total** in large numbers.

**f) "Choose payment method"** (always last):
- When online payment is OFF, it is just text: "Pay at the counter — cash or UPI." or "Cash on delivery — cash or UPI."
- When online payment is ON, there are two radio cards: **Pay at counter** (or **Cash on delivery**) "Cash or UPI", and **Pay now with UPI** "Google Pay, PhonePe, Paytm…".
- For a free-chai-only order: "Nothing to pay. This one is on us."

**g) Sticky bottom button.**
- The label is **"Place order · ₹150"**, **"Pay ₹150 with UPI"** or **"Get my free chai"**.
- While something is missing, the button is greyed out and one bold line above it says what to fix, in this order: Your cart is empty → We're closed… → Choose pickup or delivery → Delivery is off right now… → Add ₹19 more for delivery → Tap "Use my current location" → Finding your location… → You're outside our delivery area → Remove the sold-out item → Add your name → Add your phone number → Check your phone number (10 digits) → Add your building or PG name → Add your flat or room number → Checking your offer… → Getting UPI ready….

**Paying with UPI:**
- The Razorpay payment sheet is prepared while the form is being filled, so the final tap opens it instantly, with no "pop-up blocked".
- The sheet shows the cafe name and amount (and a "Test Mode" ribbon while testing), and lets the customer pay with a UPI app.
- The order reaches the counter only after the payment succeeds.
- If the sheet is closed, the checkout shows: "Payment not finished, so the order was not placed. Tap the button to try again."

### Order screen (after placing) — the token screen on the phone

- **Huge "#22"** with "Show this number at the counter" (for delivery: "Your order number").
- **One sentence for the current stage:**
  - "We have your order. The counter will start it shortly."
  - "Your order is being prepared."
  - Turmeric box: **"Ready! Collect it at the counter."**
  - "On the way — keep your phone close."
  - "Collected. Enjoy!" or "Delivered. Enjoy!"
  - Red: "This order was cancelled." or "We couldn't deliver this order. Please call the cafe."
- **Progress steps:** round icons with labels. Pickup has 3: Received → Preparing → Ready. Delivery has 4: Received → Preparing → On the way → Delivered. Done steps get a brown tick; the current one is coloured (turmeric, then blue, then green).
- **"🔔 Notify me when it's ready"** (one outlined button, only on browsers that support push). After tapping: "✓ We'll send you a notification".
- "Turn on the sound for the ready alert" (only if the browser blocked sound).
- **"+1 Kulhad earned!" popup.** When the order is handed over and earns a kulhad (₹49 or more, one a day), a dark green popup appears over the screen:
  - A gold circle with a kulhad dropping in, **"+1 Kulhad earned!"**, and "4 of 7 collected. 3 more and a Large Chai is FREE."
  - A row of 7 small dots, the new one filling in gold.
  - A gold button **"See my card"** and a ✕ to close.
  - On the 7th kulhad it says **"Your FREE Large Chai is ready!"** with a gift, and the button is **"See my free chai"**.
  - "See my card" opens My account, where the new kulhad stamps into the card.
- On the 2nd or 3rd order: a small skippable card **"When's your birthday? A gift that week."** with Day and Month pickers, Save and Skip.
- **Bill card "Asha's order":**
  - The lines, any coupon or birthday line, the delivery fee and the note.
  - The bottom line is "Pay at counter (cash or UPI) ₹150", or "Paid ✓ online ₹150", or "Nothing to pay (Kulhad Club) ₹0".
- Delivery orders get a red outlined **"Cancel order"** button, only before the cafe accepts the order (and never for orders paid online).
- Bottom: two buttons, **"Order something else"** (dark) and **"📞 Call cafe"** (outlined; opens the dialer).
- **Ready alarm:** if this screen is open when the order becomes Ready, a **full-screen green message** appears: ✓, "#22", **"Your order is ready!"**, "Collect it at the counter.", OK. It comes with 3 dings and a vibration. For delivery the trigger is "Out for delivery": "Your order is on the way! Keep your phone close."

### Kulhad Club (the loyalty card) — the one eye-catching piece

- **Card** (dark green with gold): "Kulhad Club" and a big gold "3/7".
  - Below are 8 squares in 2 rows: 7 kulhad drawings and, in the 8th, a **gold "🎁 FREE"** square. Filled kulhads are terracotta with gold rims and steam; empty ones are dashed outlines.
  - Text: **"4 more kulhads, then a FREE Large Chai (worth ₹40)"**, plus small text "1 kulhad for each collected order of ₹49 or more, one a day."
- **Close to the reward:** at 5 kulhads, gold text "Just 2 more to your FREE Large Chai". At 6, the 7th square glows gold and the text reads **"One more order = FREE Large Chai"**.
- **At 7 kulhads**, the card becomes a **gold ticket** with notched sides:
  - 🎁, then "Your Kulhad Club reward is ready" (or "Card complete!…" when it just happened).
  - Huge **"FREE"**, "1 Large Elaichi Chai", "~~₹40~~ ₹0".
  - A dark button **"Add my free chai"** and the line "Add it to any order, or order it on its own for pickup."
  - When it just unlocked, the ticket pops in once and a shine sweeps across it (nothing moves when the phone has animations turned off).
  - A push notification also arrives: "Your FREE Large Chai is ready! Add it to your next order."
- "Add my free chai" (or "Add free" on the menu strip) opens the checkout with the free Large chai already added, switched to pickup when the cart is empty.

### My account (profile button)

- "‹ My account".
- The first time, a box "Your mobile number" with a Continue button.
- After that, a **profile card** at the top: a big brown circle with the name's first letter, the **name** (as typed in the last order) in bold, the phone number under it, and a Change button.
- The **Kulhad Club card or ticket**.
- No birthday here (the birthday is asked only on the order screen).
- **Past orders:** rows like "#4 · 30 Oct, pickup · Collected · ₹60 ›". Each opens its order screen.
- Messages when there's nothing yet: "No orders from this phone yet. Collect 7 kulhads (one per order of ₹49 or more) and get a FREE Large Chai…". Before the first order is collected: "Your Kulhad Club card starts when your first order is collected…".

### Push notifications the customer can get

- "#22 — Your order is ready! Collect it at the counter."
- "#22 — Your order is on the way!"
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
  - **Service:** Live Orders (with a turmeric badge counting new orders), Order History, Token screen ↗ (opens in a new tab).
  - **Manage:** Menu, Offers & Coupons, Customers, Notifications.
  - **Business:** Reports, Settings.
  - The active item is lighter, with a white bar on its left edge.
  - Bottom: a round avatar with "A" or "S", the role name ("Admin · Logs out when idle" or "Staff · Counter laptop"), and a log-out icon.
- **Staff sees only** Live Orders, Token screen and Menu (sold-out switches only, no prices).
- A **yellow bar at the very top** while Razorpay test keys are in use: "Test mode — no real payments."
- **Every screen** opens with a white header bar: the title on the left, that screen's controls on the right. The content sits in white cards with thin borders.

### Live Orders (the main screen)

**Header:**
- "Live Orders" with the date under it ("Friday, 30 October") on the left.
- On the right, the two switches that change the shop, with the state in words: **Accepting orders** (or red **Not accepting orders**) and **Delivery on** (or red **Delivery off**).
- Next to them a **This laptop** button. It opens a small menu with Sound, Auto-print and a 🖨 **Test print** button. If Sound or Auto-print is off, the button turns turmeric and says so ("Sound off").

**Red or turmeric banners** when needed:
- "Not accepting orders. Customers still see the menu…"
- "Delivery is OFF. Customers can only choose pickup."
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
- **Ready · Out for delivery** (green)
- An empty column says "No orders".

**Order slips** are styled as **paper kitchen chits** pinned to the rail: a little metal pin at the top and a torn zig-zag bottom edge. Each slip shows, top to bottom:
- A big **"#12"** and a timer pill "⏱ 4 min", which goes **red at 10 minutes**.
- A tag: **PICKUP** (outlined) or **DELIVERY** (filled), plus the stage ("Waiting for accept" or "Out for delivery"), plus a turmeric **NEW** tag until someone opens the slip.
- **Unopened new orders** are cream with a turmeric outline, and a ding repeats every 30 seconds until someone clicks the slip.
- **Delivery block** (grey box):
  - 📍 "Sunrise PG, 204 · near Genpact".
  - "✓ Location checked · 322 m, GPS ±12 m · Map", where Map opens Google Maps. If the location wasn't checked: **"⚠ Location not verified: call before accepting"**.
  - **"New customer"** tag with a big **"Call customer · 91234 56700"** button, or a history line "7 delivered, 0 failed · phone".
- **Items** between dashed lines, in large bold text: "Elaichi Chai M ×2". A reward line shows "Elaichi Chai L ×1 FREE".
- "Note: less sugar", then the name and time ("Asha · 9:14 pm"), and the offer used in green ("Coupon CHAI10 −₹12" or "FREE Large Chai (Kulhad Club)").
- **Payment box** — shows what the customer chose at checkout and whether it's paid. There is nothing to tap:
  - Counter: "Pay at counter **₹150**", then a turmeric chip **"⏱ Not paid yet"** and "Customer pays when collecting."
  - Delivery: "Cash on delivery **₹160**", **"⏱ Not paid yet"**, "Rider collects cash or UPI."
  - Paid online: a green box "Paid online by UPI **₹150**", a green chip **"✓ Paid"**, "Nothing to collect."
  - Free chai only: "FREE from Kulhad Club ₹0", **"✓ Paid"**.
  - A counter or delivery order counts as paid once staff marks it **Collected** or **Delivered**.
- **One big dark button for the next step only:**
  - Pickup: **Accept & print** (or **Accept** when auto-print is off) → **Mark ready** → **Collected**.
  - Delivery: **Accept & print** → **Out for delivery** → **Delivered**.
- **Two small links at the bottom:**
  - **Reprint**.
  - **Cancel order**, or **Reject** for a new delivery, or **Customer not found** while out for delivery.
  - Each asks for confirmation. Customer not found explains: "This number gets a strike. After 2 strikes, cash on delivery is switched off." Cancelling an online-paid order reminds staff to refund it in Razorpay.

**Printing (Epson 80 mm thermal, automatic on Accept):**
- **Kitchen slip (KOT):**
  - "KITCHEN ORDER", a huge **#12**, and a boxed **PICKUP** or **DELIVERY**.
  - The date and time.
  - Big bold items with size and quantity ("Elaichi Chai M ×2", "… L ×1 FREE"), and "NOTE: …".
  - The customer's name. **No prices, no logo.**
- **Delivery orders also print a rider slip:** "DELIVERY", the token, name, phone, address and landmark, and "Location: checked (322 m, GPS ±12 m)" or "NOT VERIFIED — call first". Then the items, and a boxed **"COLLECT ₹160 (COD)"** or "PAID (ONLINE) — collect nothing".
- **Test print** prints a sample slip.

### Other dashboard screens (Admin)

- **Order History:**
  - A search card: business day (date), token number, or phone ("e.g. 43210").
  - A table: Token, When, Customer, Items (with any note), Total (with "Paid at counter / Paid on delivery / Paid online (UPI) / Free (Kulhad Club) / Not paid" and the offer used), Status (Collected, Delivered, Cancelled, Customer not found…), and a **Reprint** button.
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
  - One card per customer: name and phone, Visits (and the last visit date), **Kulhad Club 3/7 kulhads** (or "· FREE Large Chai ready"), Birthday, Deliveries ("7 delivered, 0 failed · 1 strike"), and Cash on delivery (Allowed, or OFF in red).
  - Buttons: **Give FREE Large Chai**, Add / Change birthday, Remove birthday, Block / Unblock cash on delivery (each with a confirm).
- **Notifications:**
  - "Send an offer or festival message", with how many phones it will reach.
  - A text box ("e.g. Happy Diwali! Kesar Chai L for ₹40 today only.") with a **live preview** that looks like a phone notification (the cafe icon, "Choorma à Chai" and the text).
  - **Send notification**, which asks "Send this to 23 phones?".
- **Reports:**
  - A Today / This week / This month toggle, and a note "business days run 8 AM to 8 AM · collected and delivered orders only".
  - Number tiles: Sales, Orders, Average order, Deliveries, Discounts given, Cancelled / not delivered.
  - Bar charts:
    - **How customers paid:** At counter or on delivery (cash / UPI), Paid online (Razorpay UPI).
    - **Best sellers.**
    - **Busiest hours**, from 8 AM to 7 AM.
- **Settings** — one card each, each with its own Save:
  - Cafe info: name, phone, address, latitude and longitude.
  - Hours: opens, closes, last order, last delivery order, optional weekly off day.
  - Delivery: radius in metres, minimum order, free delivery from, fee.
  - Birthday offer: ₹ off, minimum order.
  - **Kulhad Club reward:** which chai is the free Large one (default Elaichi Chai).
  - **Online payment (Razorpay):** an ON / OFF switch with a note about the keys and test mode.
  - **Passwords:** a new staff password and a new admin password, with "Show passwords".
  - **QR code:** "Open the printable QR page ↗". That page shows the cafe address it encodes, a **Print** button, and the printable card (logo, "Scan to order", "Pickup at the counter or home delivery within 500 m", the QR and the address).

---

## 3. Token screen (`/screen`, the TV / tablet at the counter)

- **Full screen, dark brown, white text, no login.** It is built to run on old phones, tablets and smart-TV browsers.
- Heading **"✓ Now ready"** with a green tick circle.
- Below it, **huge token numbers** of pickup orders that are ready, side by side ("12  15  18"). The **newest one sits in a green box.**
- With nothing ready: "No orders ready yet."
- A **ding** plays for every newly ready token. A footer hint "Tap the screen once to turn on the ding." shows until someone taps. When the connection drops: "Connection lost — trying again…".
- **Only token numbers** — never names or phones. Delivery orders are not shown. A number disappears when staff marks the order **Collected**.

---

## 4. Website (`/`, the cafe's public page)

A plain, fast page, phone first. Everything on it comes from Settings and the menu.

- **First screen, dark logo green, fills the whole screen:** the logo; "Choorma à Chai" in gold; the tagline **"Every Kulhad Starts A Conversation"** large in white; "Kulhad chai, choorma, coffee, shakes and snacks in Sector-69, Gurugram."; the status (green dot "Open · orders till 1:45 AM", or a hollow dot "Closed." with the reason); the owner's offer text if there is one; a gold **Order now** and **Call the cafe**; a small gold arrow at the bottom that scrolls down (it moves gently, and stays still when the phone has animations turned off). On a phone: logo on top, text below, centred, buttons full width. On a laptop: text on the left, logo large on the right.
- **Slim bar:** comes up right after the first screen, then stays stuck to the top: small icon and "Choorma à Chai" on the left, a gold **Order now** on the right, a thin gold line under it.
- **Choorma Special:** heading centred, two photo cards side by side (stacked on a phone), each with name, price and an **Order** button that opens the menu with that item's sheet open. A sold-out item shows "Sold out" instead.
- **On the menu:** rows like a printed menu: "Chai ······ from ₹20 ›", with the first few items under each. Tapping a row opens the menu at that category. On a laptop the row turns white and the arrow moves a little on hover.
- **Kulhad Club:** the same dark green card as in the app: 7 kulhads and a gold FREE place, "7 kulhads, then a Large Elaichi Chai is free (worth ₹40).", and a gold **See my card** button. This is the only place with kulhad icons.
- **Pickup or home delivery:** the two ways, with the real radius, minimum and fee. Delivery is hidden when it is switched off.
- **Find us:** "8 AM to 2 AM", last order time, the address, **Get directions**, **View on map** (both free Google Maps links) and **Call**.
- **Footer, brown, four columns (stacked on a phone):** icon, name and tagline; address, phone and hours; Menu, My stamp card, Instagram; Terms, Privacy, Refunds, Contact. Bottom line: "© 2026 Choorma à Chai · Photos are for reference only."
- **When the cafe is closed:** Order now and Order say **See the menu**.
- **`/contact`, `/terms`, `/privacy`, `/refund`:** simple text pages with the cafe name and an **Order now** button on top.
- **Unknown addresses:** "This page doesn't exist", with **See the menu** and **Go to the website**.
- There is no link to the dashboard anywhere on the website.

---

## 5. The whole journey, end to end

**Pickup (customer sitting in the cafe)**
1. Scans the table QR → menu.
2. Adds items → "View cart".
3. Picks **Pickup at counter**, types name and phone, sees the bill → **Place order · ₹150** (one light haptic tap).
4. Phone shows **#12**; back on the menu, the order tracker card sits at the bottom. On the laptop a new cream slip rings in the **New** column, showing "Pay at counter ₹150 · ⏱ Not paid yet".
5. Staff taps **Accept & print** → the kitchen slip prints → the customer's steps move to Preparing.
6. Staff taps **Mark ready**:
   - The customer's phone shows the full-screen green "Your order is ready!" with dings (and a push).
   - The tracker card on the menu turns turmeric.
   - **#12 appears on the TV** with a ding.
7. The customer shows #12 at the counter and pays (cash or UPI). Staff taps **Collected**, which also counts it as paid.
8. #12 leaves the TV. The phone shows "Collected. Enjoy!" and the **"+1 Kulhad earned!" popup** → "See my card" opens My account with the new kulhad stamping in.

**Home delivery (PG room within 500 m)**
1. Scans the same QR (on a poster in the PG) → menu → cart.
2. Picks **Home delivery** → the GPS check runs → "You're 322 m from the cafe. We deliver here."
3. Fills PG name, room and landmark → Cash on delivery (or Pay now with UPI) → **Place order**.
4. On the laptop: a DELIVERY slip, "Waiting for accept", the address, "Location checked · 322 m", and a "Call customer" button for first-timers.
5. Staff taps **Accept & print** → the kitchen slip and the rider slip ("COLLECT ₹160 (COD)") print.
6. **Out for delivery** → the phone gets "Your order is on the way!".
7. **Delivered** (counts as paid) → the "+1 Kulhad earned!" popup.

If the customer wasn't there, staff taps **Customer not found** → 1 strike (2 strikes switch off cash on delivery for that number).

**Free chai**
- The 7th kulhad lands → the popup says "Your FREE Large Chai is ready!" (and a push) → My account shows the gold "FREE" ticket → the menu shows a gold strip and a profile badge.
- **Add my free chai** → the checkout already has "Elaichi Chai (Large) ~~₹40~~ FREE" → **Get my free chai** (a ₹0 pickup order), or the customer adds more items.
- On the laptop the slip reads "Elaichi Chai L ×1 FREE" and "FREE from Kulhad Club ₹0 · ✓ Paid". The card starts again at 0.
