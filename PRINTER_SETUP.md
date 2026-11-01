# Printer setup — Epson TM-T82 (80 mm) on the counter laptop

Goal: when staff tap **Accept**, the kitchen slip (KOT) prints by itself, with no print window.
Delivery orders print a second slip for the delivery person.

> The app cannot see whether the printer is switched on or connected (no browser can).
> If a slip doesn't come out, check the printer — the app will not show a fake "printer connected" light.

---

## 1. Install the printer

1. Download the driver **only from Epson's website**: search "Epson TM-T82 driver" and open the result on
   **epson.com** (or epson.co.in). Choose **Windows** and download **"Advanced Printer Driver (APD)"** for TM-T82.
2. Run the installer. Click Next until it finishes.
3. Connect the printer to the laptop with the **USB cable**, put in an 80 mm paper roll, and switch it on.
4. Windows finds it by itself. Wait a minute.

## 2. Make it the default printer

1. Press the Windows key, type **Printers & scanners**, open it.
2. Turn **OFF** "Let Windows manage my default printer" (at the bottom).
3. Click **EPSON TM-T82 Receipt** → **Set as default**.
4. Click **Print a test page**. A test page should come out. If not, switch the printer off and on and try again.

## 3. Paper size 80 mm (no long blank paper)

1. In Printers & scanners, click the Epson → **Printing preferences**.
2. Paper size: **Roll Paper 80 x 297 mm**.
3. Find **Paper Reduction** (sometimes called "paper saving"): set **Bottom margin** to **reduce / on**.
   This stops the printer feeding a long blank piece after each slip.
4. Find **Paper Cut** / **Cut at end of document**: turn it **on** (if your model has a cutter).
5. Click **OK**.

## 4. A Chrome shortcut that prints without asking

Chrome normally shows a print window every time. This special shortcut skips it.

1. Right-click an empty spot on the Desktop → **New** → **Shortcut**.
2. In "Type the location", paste this **as one line** (change the web address at the end to yours):

   ```
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing --autoplay-policy=no-user-gesture-required --user-data-dir="C:\ChoormaCounter" https://YOUR-SITE/admin
   ```

   - While testing on this laptop, use `http://localhost:3000/admin` instead of `https://YOUR-SITE/admin`.
   - `--kiosk-printing` = print straight to the default printer, no print window.
   - `--autoplay-policy=…` = the new-order sound plays even right after the page reloads.
   - `--user-data-dir=…` = a separate Chrome just for the counter. It works even if normal Chrome is already open.
3. Name it **Choorma Counter** → **Finish**.
4. Always open the counter screen with this shortcut.
5. The first time, log in as **Counter**. It stays logged in.

## 5. Check it in the app

1. Open the **Choorma Counter** shortcut → **Live Orders**.
2. In the top bar, press **This laptop** and make sure **Auto-print: ON**.
3. In the same menu, press **Test print**. A slip with **#0** and "TEST PRINT" should come out straight away.
4. Place a test order from a phone and press **Accept & print**: the kitchen slip prints.
   For a delivery order, a second slip prints with the address and **COLLECT ₹… (COD)**.

The slips have no prices on the kitchen copy and never the logo.

## If something is wrong

| Problem | Fix |
|---|---|
| A print window still appears | Chrome was not opened with the shortcut. Close **all** Chrome windows of the counter, open the shortcut again. |
| Nothing prints | Is the Epson the **default** printer (step 2)? Is it switched on, with paper, lid closed? Try Windows' test page. |
| Long blank paper after every slip | Turn on **Paper Reduction → Bottom margin** (step 3). |
| Text is tiny or cut off | Printing preferences → paper must be **80 mm** roll, not A4. |
| No sound for new orders | Top bar → **This laptop** → **Sound: ON**. Click once anywhere on the page. Check the laptop volume. |
| Want to print one more copy | Press **Reprint** on the order (Live Orders or Order History). |
