import type { ProductType, RoastLevel } from "@prisma/client";
import type { TasteNote } from "../../src/lib/taste-notes";

export type SeedVariant = {
  sizeGrams: 100 | 250;
  /** Price in paise (₹1 = 100 paise). */
  pricePaise: number;
  /** Initial stock only: the seed never overwrites stock on an existing variant. */
  stock: number;
};

export type SeedProduct = {
  slug: string;
  name: string;
  type: ProductType;
  origin: string;
  tasteNotes: TasteNote[];
  /** Required for COFFEE, null for TEA. */
  roastLevel: RoastLevel | null;
  description: string;
  imageUrl: string;
  brewWaterMl: number;
  brewTempC: number;
  brewTimeSec: number;
  variants: [SeedVariant, SeedVariant];
};

const image = (slug: string) => `/products/${slug}.svg`;

/** Two packs per product: [100 g, 250 g]. Prices are given in rupees for readability. */
const packs = (
  price100: number,
  stock100: number,
  price250: number,
  stock250: number,
): [SeedVariant, SeedVariant] => [
  { sizeGrams: 100, pricePaise: price100 * 100, stock: stock100 },
  { sizeGrams: 250, pricePaise: price250 * 100, stock: stock250 },
];

export const products: SeedProduct[] = [
  // ---------- Teas (15) ----------
  {
    slug: "darjeeling-first-flush",
    name: "Darjeeling First Flush",
    type: "TEA",
    origin: "India, Darjeeling",
    tasteNotes: ["floral", "fruity", "grassy"],
    roastLevel: null,
    description:
      "The spring's first plucking from Darjeeling's high gardens. A bright, light cup with a muscatel lift and a fresh, green edge.",
    imageUrl: image("darjeeling-first-flush"),
    brewWaterMl: 200,
    brewTempC: 90,
    brewTimeSec: 180,
    variants: packs(649, 24, 1449, 12),
  },
  {
    slug: "assam-ctc",
    name: "Assam CTC",
    type: "TEA",
    origin: "India, Assam",
    tasteNotes: ["malty", "earthy", "caramel"],
    roastLevel: null,
    description:
      "Strong, brisk granules that brew a deep red cup in minutes. Made for kadak chai with milk and sugar.",
    imageUrl: image("assam-ctc"),
    brewWaterMl: 200,
    brewTempC: 100,
    brewTimeSec: 240,
    variants: packs(199, 60, 449, 45),
  },
  {
    slug: "nilgiri-frost",
    name: "Nilgiri Frost",
    type: "TEA",
    origin: "India, Nilgiris",
    tasteNotes: ["citrus", "floral", "fruity"],
    roastLevel: null,
    description:
      "Plucked in the cold winter months of the Blue Mountains. Fragrant and smooth, with a clean citrus finish.",
    imageUrl: image("nilgiri-frost"),
    brewWaterMl: 200,
    brewTempC: 95,
    brewTimeSec: 210,
    variants: packs(449, 18, 999, 9),
  },
  {
    slug: "kangra-green",
    name: "Kangra Green",
    type: "TEA",
    origin: "India, Kangra",
    tasteNotes: ["grassy", "nutty", "honey"],
    roastLevel: null,
    description:
      "A gentle green tea from the foothills of the Dhauladhar range. Soft and sweet, with toasted-nut notes.",
    imageUrl: image("kangra-green"),
    brewWaterMl: 200,
    brewTempC: 80,
    brewTimeSec: 120,
    variants: packs(399, 22, 899, 10),
  },
  {
    slug: "sikkim-temi",
    name: "Sikkim Temi",
    type: "TEA",
    origin: "India, Sikkim",
    tasteNotes: ["floral", "fruity", "honey", "woody"],
    roastLevel: null,
    description:
      "From Sikkim's only tea estate, on the slopes facing Kanchenjunga. Rounded and mellow, with honeyed fruit.",
    imageUrl: image("sikkim-temi"),
    brewWaterMl: 200,
    brewTempC: 90,
    brewTimeSec: 210,
    variants: packs(549, 14, 1229, 7),
  },
  {
    slug: "ceylon-orange-pekoe",
    name: "Ceylon Orange Pekoe",
    type: "TEA",
    origin: "Sri Lanka, Nuwara Eliya",
    tasteNotes: ["citrus", "malty", "woody"],
    roastLevel: null,
    description:
      "Long, wiry leaves from Sri Lanka's highest tea region. A golden, brisk cup that works with or without milk.",
    imageUrl: image("ceylon-orange-pekoe"),
    brewWaterMl: 220,
    brewTempC: 95,
    brewTimeSec: 240,
    variants: packs(349, 30, 779, 16),
  },
  {
    slug: "japanese-sencha-uji",
    name: "Japanese Sencha (Uji)",
    type: "TEA",
    origin: "Japan, Uji",
    tasteNotes: ["grassy", "citrus", "nutty"],
    roastLevel: null,
    description:
      "Steamed green tea from Uji, near Kyoto. Vivid green, savoury and fresh; keep the water cool and the steep short.",
    imageUrl: image("japanese-sencha-uji"),
    brewWaterMl: 150,
    brewTempC: 75,
    brewTimeSec: 60,
    variants: packs(799, 12, 1799, 5),
  },
  {
    slug: "chinese-oolong-fujian",
    name: "Chinese Oolong (Fujian)",
    type: "TEA",
    origin: "China, Fujian",
    tasteNotes: ["floral", "honey", "fruity"],
    roastLevel: null,
    description:
      "Rolled, semi-oxidised leaves in the Tieguanyin style. Orchid-like aroma and a creamy, lingering finish over several infusions.",
    imageUrl: image("chinese-oolong-fujian"),
    brewWaterMl: 150,
    brewTempC: 90,
    brewTimeSec: 180,
    variants: packs(699, 16, 1549, 8),
  },
  {
    slug: "kenyan-black",
    name: "Kenyan Black",
    type: "TEA",
    origin: "Kenya, Kericho",
    tasteNotes: ["malty", "berry", "citrus"],
    roastLevel: null,
    description:
      "Grown on the high equatorial slopes of Kericho. Bold and coppery, with a bright, slightly fruity snap.",
    imageUrl: image("kenyan-black"),
    brewWaterMl: 220,
    brewTempC: 98,
    brewTimeSec: 240,
    variants: packs(299, 40, 669, 25),
  },
  {
    slug: "masala-chai-blend",
    name: "Masala Chai Blend",
    type: "TEA",
    origin: "India, Assam",
    tasteNotes: ["spicy", "malty", "woody"],
    roastLevel: null,
    description:
      "Assam tea blended with cardamom, ginger, cinnamon, clove and black pepper. Simmer with milk for a proper cutting chai.",
    imageUrl: image("masala-chai-blend"),
    brewWaterMl: 150,
    brewTempC: 100,
    brewTimeSec: 300,
    variants: packs(249, 50, 549, 35),
  },
  {
    slug: "earl-grey",
    name: "Earl Grey",
    type: "TEA",
    origin: "Sri Lanka, Dimbula",
    tasteNotes: ["citrus", "floral", "malty"],
    roastLevel: null,
    description:
      "Ceylon black tea scented with natural bergamot oil. Fragrant and refreshing, with a smooth malty base.",
    imageUrl: image("earl-grey"),
    brewWaterMl: 220,
    brewTempC: 95,
    brewTimeSec: 240,
    variants: packs(379, 28, 849, 14),
  },
  {
    slug: "jasmine-green",
    name: "Jasmine Green",
    type: "TEA",
    origin: "China, Fujian",
    tasteNotes: ["floral", "grassy", "honey"],
    roastLevel: null,
    description:
      "Green tea layered with fresh jasmine blossoms over several nights. Perfumed and delicate, with a sweet finish.",
    imageUrl: image("jasmine-green"),
    brewWaterMl: 200,
    brewTempC: 80,
    brewTimeSec: 150,
    variants: packs(499, 20, 1119, 10),
  },
  {
    slug: "white-peony",
    name: "White Peony",
    type: "TEA",
    origin: "China, Fujian",
    tasteNotes: ["floral", "honey", "fruity"],
    roastLevel: null,
    description:
      "Bai Mu Dan: young leaves and silvery buds, simply withered and dried. A pale, sweet cup with hints of melon and hay.",
    imageUrl: image("white-peony"),
    brewWaterMl: 200,
    brewTempC: 85,
    brewTimeSec: 180,
    variants: packs(899, 8, 1999, 0),
  },
  {
    slug: "chamomile-herbal",
    name: "Chamomile Herbal",
    type: "TEA",
    origin: "Egypt, Nile Delta",
    tasteNotes: ["floral", "honey", "fruity"],
    roastLevel: null,
    description:
      "Whole Egyptian chamomile flowers, naturally caffeine-free. Soft and apple-sweet, made for the end of the day.",
    imageUrl: image("chamomile-herbal"),
    brewWaterMl: 250,
    brewTempC: 100,
    brewTimeSec: 300,
    variants: packs(329, 26, 729, 13),
  },
  {
    slug: "moroccan-mint",
    name: "Moroccan Mint",
    type: "TEA",
    origin: "Morocco",
    tasteNotes: ["minty", "grassy", "smoky"],
    roastLevel: null,
    description:
      "Gunpowder green tea with dried spearmint, in the style of Moroccan atay. Cooling and lively; traditionally served sweet.",
    imageUrl: image("moroccan-mint"),
    brewWaterMl: 200,
    brewTempC: 90,
    brewTimeSec: 180,
    variants: packs(359, 32, 799, 18),
  },

  // ---------- Coffees (15) ----------
  {
    slug: "chikmagalur",
    name: "Chikmagalur",
    type: "COFFEE",
    origin: "India, Chikmagalur",
    tasteNotes: ["chocolatey", "nutty", "spicy"],
    roastLevel: "MEDIUM",
    description:
      "Shade-grown arabica from the hills where coffee first took root in India. Balanced and smooth, with cocoa and a hint of spice.",
    imageUrl: image("chikmagalur"),
    brewWaterMl: 250,
    brewTempC: 93,
    brewTimeSec: 240,
    variants: packs(399, 35, 899, 20),
  },
  {
    slug: "coorg",
    name: "Coorg",
    type: "COFFEE",
    origin: "India, Coorg",
    tasteNotes: ["chocolatey", "earthy", "spicy"],
    roastLevel: "MEDIUM_DARK",
    description:
      "Estate coffee from Kodagu, grown among pepper vines and cardamom. Full-bodied with dark chocolate and a peppery finish.",
    imageUrl: image("coorg"),
    brewWaterMl: 250,
    brewTempC: 94,
    brewTimeSec: 240,
    variants: packs(349, 42, 779, 22),
  },
  {
    slug: "araku-valley",
    name: "Araku Valley",
    type: "COFFEE",
    origin: "India, Araku Valley",
    tasteNotes: ["fruity", "citrus", "honey"],
    roastLevel: "LIGHT",
    description:
      "Grown by tribal farming cooperatives in the Eastern Ghats. A clean, bright cup with juicy fruit and honeyed sweetness.",
    imageUrl: image("araku-valley"),
    brewWaterMl: 250,
    brewTempC: 92,
    brewTimeSec: 210,
    variants: packs(599, 15, 1349, 8),
  },
  {
    slug: "baba-budangiri",
    name: "Baba Budangiri",
    type: "COFFEE",
    origin: "India, Baba Budangiri",
    tasteNotes: ["caramel", "nutty", "spicy"],
    roastLevel: "MEDIUM",
    description:
      "From the hills where, legend says, the first coffee seeds in India were planted. Caramel sweetness with a warm, nutty body.",
    imageUrl: image("baba-budangiri"),
    brewWaterMl: 250,
    brewTempC: 93,
    brewTimeSec: 240,
    variants: packs(449, 21, 999, 11),
  },
  {
    slug: "monsooned-malabar",
    name: "Monsooned Malabar",
    type: "COFFEE",
    origin: "India, Malabar Coast",
    tasteNotes: ["earthy", "woody", "spicy"],
    roastLevel: "DARK",
    description:
      "Green beans exposed to monsoon winds until they swell and mellow. Low acidity and a heavy, earthy, spiced body.",
    imageUrl: image("monsooned-malabar"),
    brewWaterMl: 250,
    brewTempC: 94,
    brewTimeSec: 240,
    variants: packs(499, 27, 1119, 14),
  },
  {
    slug: "ethiopia-yirgacheffe",
    name: "Ethiopia Yirgacheffe",
    type: "COFFEE",
    origin: "Ethiopia, Yirgacheffe",
    tasteNotes: ["floral", "citrus", "berry"],
    roastLevel: "LIGHT",
    description:
      "Washed heirloom arabica from southern Ethiopia. Jasmine aroma, lemony brightness and a tea-like body.",
    imageUrl: image("ethiopia-yirgacheffe"),
    brewWaterMl: 250,
    brewTempC: 92,
    brewTimeSec: 210,
    variants: packs(749, 13, 1679, 6),
  },
  {
    slug: "ethiopia-sidamo",
    name: "Ethiopia Sidamo",
    type: "COFFEE",
    origin: "Ethiopia, Sidamo",
    tasteNotes: ["berry", "fruity", "honey"],
    roastLevel: "LIGHT",
    description:
      "Natural-processed beans dried in the cherry. Ripe blueberry and stone fruit, with a syrupy sweetness.",
    imageUrl: image("ethiopia-sidamo"),
    brewWaterMl: 250,
    brewTempC: 92,
    brewTimeSec: 210,
    variants: packs(699, 17, 1549, 9),
  },
  {
    slug: "colombia-huila",
    name: "Colombia Huila",
    type: "COFFEE",
    origin: "Colombia, Huila",
    tasteNotes: ["caramel", "fruity", "chocolatey"],
    roastLevel: "MEDIUM",
    description:
      "High-altitude arabica from southern Colombia. Sweet caramel and red apple over a smooth chocolate base.",
    imageUrl: image("colombia-huila"),
    brewWaterMl: 250,
    brewTempC: 93,
    brewTimeSec: 240,
    variants: packs(649, 19, 1449, 10),
  },
  {
    slug: "brazil-cerrado",
    name: "Brazil Cerrado",
    type: "COFFEE",
    origin: "Brazil, Cerrado Mineiro",
    tasteNotes: ["nutty", "chocolatey", "caramel"],
    roastLevel: "MEDIUM_DARK",
    description:
      "Sun-dried coffee from Brazil's high savanna. Nutty and chocolatey with a round, low-acid body; great with milk.",
    imageUrl: image("brazil-cerrado"),
    brewWaterMl: 250,
    brewTempC: 94,
    brewTimeSec: 240,
    variants: packs(449, 38, 999, 24),
  },
  {
    slug: "guatemala-antigua",
    name: "Guatemala Antigua",
    type: "COFFEE",
    origin: "Guatemala, Antigua",
    tasteNotes: ["chocolatey", "spicy", "smoky"],
    roastLevel: "MEDIUM",
    description:
      "Grown in volcanic soil between three volcanoes. Cocoa and baking spice with a gentle smoky finish.",
    imageUrl: image("guatemala-antigua"),
    brewWaterMl: 250,
    brewTempC: 93,
    brewTimeSec: 240,
    variants: packs(679, 14, 1499, 7),
  },
  {
    slug: "kenya-aa",
    name: "Kenya AA",
    type: "COFFEE",
    origin: "Kenya, Nyeri",
    tasteNotes: ["berry", "citrus", "fruity"],
    roastLevel: "LIGHT",
    description:
      "The largest AA-grade beans from the slopes of Mount Kenya. Blackcurrant and grapefruit, with a bold, juicy acidity.",
    imageUrl: image("kenya-aa"),
    brewWaterMl: 250,
    brewTempC: 92,
    brewTimeSec: 210,
    variants: packs(849, 0, 1899, 6),
  },
  {
    slug: "sumatra-mandheling",
    name: "Sumatra Mandheling",
    type: "COFFEE",
    origin: "Indonesia, Sumatra",
    tasteNotes: ["earthy", "woody", "chocolatey", "spicy"],
    roastLevel: "DARK",
    description:
      "Wet-hulled arabica from northern Sumatra. Syrupy and full, with cedar, dark chocolate and an earthy depth.",
    imageUrl: image("sumatra-mandheling"),
    brewWaterMl: 250,
    brewTempC: 94,
    brewTimeSec: 240,
    variants: packs(699, 16, 1569, 9),
  },
  {
    slug: "costa-rica-tarrazu",
    name: "Costa Rica Tarrazu",
    type: "COFFEE",
    origin: "Costa Rica, Tarrazu",
    tasteNotes: ["citrus", "honey", "caramel"],
    roastLevel: "MEDIUM",
    description:
      "Honey-processed beans from the high valleys south of San José. Clean and sweet, with orange-peel brightness.",
    imageUrl: image("costa-rica-tarrazu"),
    brewWaterMl: 250,
    brewTempC: 93,
    brewTimeSec: 240,
    variants: packs(729, 12, 1629, 6),
  },
  {
    slug: "house-espresso-blend",
    name: "House Espresso Blend",
    type: "COFFEE",
    origin: "India & Brazil",
    tasteNotes: ["chocolatey", "caramel", "nutty", "smoky"],
    roastLevel: "DARK",
    description:
      "Our everyday espresso: Indian robusta for crema and Brazilian arabica for sweetness. Thick, chocolatey and made for milk drinks.",
    imageUrl: image("house-espresso-blend"),
    brewWaterMl: 60,
    brewTempC: 93,
    brewTimeSec: 30,
    variants: packs(429, 55, 949, 40),
  },
  {
    slug: "south-indian-filter-coffee",
    name: "South Indian Filter Coffee (Chicory Blend)",
    type: "COFFEE",
    origin: "India, Karnataka",
    tasteNotes: ["chocolatey", "caramel", "woody"],
    roastLevel: "MEDIUM_DARK",
    description:
      "Karnataka coffee blended 80:20 with roasted chicory for a strong decoction. Brew in a steel filter and finish with hot milk and sugar.",
    imageUrl: image("south-indian-filter-coffee"),
    brewWaterMl: 150,
    brewTempC: 96,
    brewTimeSec: 600,
    variants: packs(229, 60, 499, 50),
  },
];
