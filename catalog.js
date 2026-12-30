/*
 * catalog.js - the pieces the phone knows about.
 *
 * The LED sends a piece's number (DEFAULT_ARTWORK / the exhibit chosen in the
 * Arduino sketch). The phone looks the number up here to show the image, title
 * and specs instantly - an image is far too big to send through a blinking LED
 * at ~1 byte per second.
 *
 * Fields
 *   kind        : 'artwork' or 'technology' (only changes the small label on the card)
 *   meta        : short lines under the title
 *   specs       : [label, value] rows shown as a table (optional)
 *   image       : local file in phone/images/ - works offline, recommended in a museum
 *   imageOnline : used if the local file is missing (optional)
 *   imageCredit : shown under the image (optional)
 *   description : the full text, stored here and shown as soon as the ID arrives
 *   lightText   : the short fact the Arduino sends through the light (TEXT_n in the
 *                 sketch). Used by demo mode (index.html?demo=3) - keep them identical.
 */
window.CATALOG = {
  1: {
    kind: 'artwork',
    title: 'Mona Lisa',
    altTitle: 'La Gioconda',
    meta: ['Leonardo da Vinci, c. 1503–1519', 'Oil on poplar panel · 77 × 53 cm', 'Musée du Louvre, Paris'],
    image: 'images/mona-lisa.jpg',
    imageOnline: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/ec/' +
      'Mona_Lisa%2C_by_Leonardo_da_Vinci%2C_from_C2RMF_retouched.jpg/' +
      '500px-Mona_Lisa%2C_by_Leonardo_da_Vinci%2C_from_C2RMF_retouched.jpg',
    imageCredit: 'Public domain, via Wikimedia Commons',
    description:
      'Leonardo da Vinci began this portrait around 1503 and kept refining it for years. ' +
      'It is believed to show Lisa Gherardini, wife of the Florentine merchant Francesco ' +
      'del Giocondo, which is where its Italian name, La Gioconda, comes from. Leonardo\'s ' +
      'sfumato technique - soft transitions of light and shadow with no hard outlines - ' +
      'gives her smile its famously elusive quality. The painting was stolen from the ' +
      'Louvre in 1911 and recovered in 1913.',
    lightText: 'Stolen in 1911, found in 1913'
  },

  2: {
    kind: 'artwork',
    title: 'The Vision of Constantine',
    altTitle: 'Equestrian statue of Constantine the Great',
    meta: ['Gian Lorenzo Bernini, 1654–1670', 'Marble and stucco · about 6.4 m high with its base',
           'Foot of the Scala Regia, Apostolic Palace, Vatican City'],
    image: 'images/vision-of-constantine.jpg',
    description:
      'Bernini shows the Roman emperor Constantine the Great at the moment he sees a cross ' +
      'in the sky before the Battle of the Milvian Bridge in 312. Constantine looks up in awe ' +
      'as his horse rears. Planned in 1654 under Pope Innocent X and reworked for its final ' +
      'setting, the statue was unveiled in 1670 at the foot of the Scala Regia, the grand ' +
      'staircase Bernini redesigned between St Peter\'s Basilica and the Apostolic Palace. ' +
      'A huge sculpted drapery billows behind horse and rider.',
    lightText: 'Unveiled at the Vatican in 1670'
  },

  3: {
    kind: 'technology',
    title: 'Tesla Cybercab',
    altTitle: 'Driverless robotaxi',
    meta: ['Tesla, Inc. · unveiled October 2024', 'Made at Gigafactory Texas since 2026'],
    specs: [
      ['Type', 'Two-seat driverless robotaxi; no steering wheel, pedals or side mirrors'],
      ['Motor', 'Single front motor, 163 kW (219 hp), front-wheel drive'],
      ['Battery', '47.6 kWh lithium-ion (4680 cells)'],
      ['Range', 'About 293 mi (472 km), EPA estimate'],
      ['Efficiency', '165 Wh per mile'],
      ['Curb weight', '3,113 lb (1,412 kg)'],
      ['Doors', 'Automatic butterfly doors, no handles'],
      ['Charging', 'DC fast charging (NACS port); wireless charging planned for fleet hubs'],
      ['Drag coefficient', 'Under 0.20'],
      ['In service', 'Paid Robotaxi rides in Austin, Texas since 4 September 2026'],
    ],
    image: 'images/tesla-cybercab.jpg',
    description:
      'The Cybercab is a two-seat electric car built only to drive itself: it has no ' +
      'steering wheel, no pedals and no side mirrors. Tesla unveiled it at its "We, Robot" ' +
      'event in October 2024, started production at Gigafactory Texas in 2026, and began ' +
      'carrying paying passengers in Austin through its Robotaxi service in September 2026.',
    lightText: 'No steering wheel or pedals'
  },

  4: {
    kind: 'technology',
    title: 'HP OmniBook 3 16"',
    altTitle: 'Everyday laptop',
    meta: ['HP · 2026 range', 'Specs vary by model; ranges below'],
    specs: [
      ['Display', '16" 16:10, 1920 × 1200 ("2K") IPS, 300–400 nits; OLED option'],
      ['Processor', 'Up to AMD Ryzen AI 7 H 445, Intel Core Ultra 7 355 or Snapdragon X'],
      ['Memory', '4–16 GB (models on HP\'s US store)'],
      ['Storage', '128–256 GB SSD (models on HP\'s US store)'],
      ['Keyboard', 'Full size with number pad; backlit on some models'],
      ['Battery', '3-cell, 41 Wh (retail model)'],
      ['Weight', 'About 1.64 kg (16-bu0000 model)'],
      ['Ports', 'USB-C with charging, USB-A, HDMI, headphone jack (16-bu0000 model)'],
    ],
    image: 'images/hp-omnibook-3-16.jpg',
    description:
      'The OmniBook 3 16-inch is HP\'s everyday laptop for students and home users: a large ' +
      '16:10 screen, a full-size keyboard with a number pad, and long battery life. HP sells ' +
      'it with processors from AMD, Intel and Qualcomm, so the exact specs depend on the model.',
    lightText: 'Full keyboard with a number pad'
  },

  5: {
    kind: 'technology',
    title: 'iPhone Duo',
    altTitle: 'Apple\'s first foldable iPhone',
    meta: ['Apple · announced 9 September 2026', 'On sale since 23 October 2026, from $1,999 (US)'],
    specs: [
      ['Inner display', '7.6" foldable OLED, 1878 × 2670 at 430 ppi'],
      ['Outer display', '5.4" OLED, 1398 × 2034 at 460 ppi'],
      ['Both displays', 'ProMotion up to 120 Hz, up to 3000 nits outdoors'],
      ['Chip', 'A20 Pro: 6-core CPU, 7-core GPU, dual 16-core Neural Engine'],
      ['Rear cameras', '48 MP Fusion Main (ƒ/1.6) + 48 MP Fusion Ultra Wide (ƒ/2.2)'],
      ['Front camera', '12 MP Center Stage'],
      ['Battery', 'Up to 44 h video (outer display), 31 h (inner display)'],
      ['Storage', '256 GB, 512 GB, 1 TB or 2 TB'],
      ['Size', 'Open 164.6 × 117.8 × 5.2 mm; closed 84.1 × 117.8 × 11.3 mm; 254 g'],
      ['Build', 'Titanium foldable design, Ceramic Shield 2 front, IP68'],
      ['Security', 'Touch ID in the side button'],
      ['Wireless', '5G (Apple C2 modem), Wi-Fi 7, Bluetooth 6'],
      ['Colours', 'Night Sky, Star White'],
    ],
    image: 'images/iphone-duo.jpg',
    description:
      'iPhone Duo is Apple\'s first foldable iPhone, announced alongside the iPhone 18 Pro ' +
      'in September 2026 and released in October. It opens like a book from a 5.4-inch phone ' +
      'into a 7.6-inch screen for running apps side by side, and it is the thinnest iPhone ' +
      'Apple has made when open.',
    lightText: 'Apple\'s first foldable iPhone'
  }

  // Add more pieces here. The number must match the exhibit number in the Arduino sketch.
};
