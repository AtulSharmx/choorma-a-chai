// Transcribed from the printed menu. Prices in ₹ and final (no tax on top).
// [name, price or [S, M, L], toConfirm]
type SeedItem = [name: string, price: number | [number, number, number], toConfirm?: boolean];

/**
 * Stock photo in public/menu/ for a seeded item (free Unsplash / Pexels photos, listed in PHOTO_CREDITS.md).
 * Any photo can be replaced from the admin Menu (the owner will add the cafe's own Choorma photos).
 */
export const stockPhoto = (name: string) => `/menu/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.webp`;

export const MENU_SEED: [category: string, items: SeedItem[]][] = [
  ['Chai', [
    ['Elaichi Chai', [20, 30, 40]],
    ['Adrak Chai', [20, 30, 40]],
    ['Chocolate Chai', [20, 30, 40]],
    ['Rose Chai', [25, 35, 45]],
    ['Paan Chai', [25, 35, 45]],
    ['Kesar Chai', [30, 40, 50]],
  ]],
  ['Choorma Special', [
    ['Desi Ghee Choorma', 50],
    ['Dry Fruit Choorma', 70],
  ]],
  ['Hot Coffee', [
    ['Hot Coffee', 30],
    ['Strong Coffee', 40],
    ['Chocolate Coffee', 50],
    ['Caramel Coffee', 60],
  ]],
  ['Cold Coffee', [
    ['Classic Cold Coffee', 59],
    ['Strong Cold Coffee', 69],
    ['Chocolate Cold Coffee', 69],
    ['Caramel Cold Coffee', 89],
    ['Hazelnut Cold Coffee', 99],
    ['Nutella Cold Coffee', 99],
  ]],
  ['Mojito', [
    ['Classic Mojito', 69],
    ['Green Apple Mojito', 79],
    ['Watermelon Mojito', 79],
    ['Mint Mojito', 89, true], // name partly unreadable on the printed menu
    ['Blue Berry Mojito', 89],
  ]],
  ['Shakes', [
    ['Vanilla Shake', 79],
    ['Strawberry Shake', 79],
    ['Chocolate Shake', 89],
    ['Butterscotch Shake', 99],
    ['Kit-Kat Shake', 109],
    ['Oreo Shake', 109],
  ]],
  ['Burger', [
    ['Aloo Tikki Burger', 49],
    ['Veg Cheese Burger', 59],
    ['Tandoori Burger', 79],
    ['Healthy Paneer Burger', 89],
    ['Special Burger', 99],
  ]],
  ['Sandwich', [
    ['Corn Cheese Sandwich', 59],
    ['Veggies Sandwich', 69],
    ['Paneer Taka Tak Sandwich', 89],
    ['Tandoori Paneer Sandwich', 99],
    ['Special Sandwich', 109],
  ]],
  ['Fries', [
    ['Salted Fries', 79],
    ['Masala Fries', 89],
    ['Pops Fries', 89, true],
    ['Peri Peri Fries', 99],
    ['Cheese Fries', 99],
  ]],
  ['Pasta', [
    ['Red Sauce Pasta', 109],
    ['White Sauce Pasta', 119],
    ['Mix Sauce Pasta', 129],
  ]],
  ['Wraps', [
    ['Aloo Tikki Wrap', 79],
    ['Veg Classic Wrap', 89],
    ['Tandoori Paneer Wrap', 99],
  ]],
  ['Maggie', [
    ['Plain Maggie', 49],
    ['Double Masala Maggie', 59],
    ['Veggie Maggie', 69],
    ['Corn Cheese Maggie', 79],
    ['Tandoori Maggie', 89],
  ]],
];
