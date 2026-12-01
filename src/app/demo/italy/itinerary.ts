import type { SampleCard } from '@/lib/sampleTrip/itinerary';
import { addDays, type SampleSpec } from '@/lib/sampleTrip/plan';

// The front page's second example (1 Dec 2026): eleven days in Rome, Florence and a Chianti villa
// for three generations. Seven travellers (grandparents 76 and 74, parents 44 and 42, kids 12, 9
// and 5), so it shows what a family of four can't: rest afternoons, short drives, a nine-seat van,
// two hotels and a villa, a one-way car, a connection home, and timed tickets for seven.
// Real places (italy/places.json, looked up on Google for this trip); the family, the bookings
// and the confirmation numbers are made up.
//
// Days run Friday to Monday on purpose: the Vatican Museums close on Sunday, the Uffizi and the
// Accademia on Monday, and Antinori's tastings run on Saturday.

export const I = {
  fco: 'ChIJHxSYOHnwJRMRbzFY47QT5a8',
  hotelRome: 'ChIJZaLdOiphLxMRtkwRrllbMGo',
  navona: 'ChIJPRydwYNgLxMRSjOCLlYkV6M',
  daFrancesco: 'ChIJ-0huSkVgLxMRwyDaaXfRhzI',
  colosseum: 'ChIJrRMgU7ZhLxMRxAOFkC7I8Sg',
  forum: 'ChIJ782pg7NhLxMR5n3swAdAkfo',
  taverna: 'ChIJXdzO3LNhLxMRtdzzdg7hqW8',
  trevi: 'ChIJ1UCDJ1NgLxMRtrsCzOHxdvY',
  gelatoTeatro: 'ChIJd5qTJltgLxMRBv4VbhbC9nA',
  armando: 'ChIJcwb92FFgLxMR_nDe5ODn_ZE',
  vatican: 'ChIJKcGbg2NgLxMRthZkUqDs4M8',
  stPeters: 'ChIJWZsUt2FgLxMRg1KHzXfwS3I',
  pizzarium: 'ChIJr76feHtgLxMRSpUk8Ed4h24',
  pantheon: 'ChIJqUCGZ09gLxMRLM42IPpl0co',
  roscioli: 'ChIJ4T6-zEhgLxMRSa1VL3N0DyY',
  termini: 'ChIJ7__AOaRhLxMRlKlh8r59MKQ',
  smn: 'ChIJiVAKEaVWKhMRKcPGvSboWBk',
  hotelFlorence: 'ChIJVYTq1xZLKhMR9hdzECEEL0Q',
  uffizi: 'ChIJgZDFjQBUKhMRzcTwm8i33s0',
  bucaMario: 'ChIJ2-Em1atWKhMRhtzUGlOFARo',
  accademia: 'ChIJJ7mRvIxVKhMRx6JB-q73TG0',
  mercato: 'ChIJl8DqtwJUKhMRtRP0_Mh84X0',
  ponteVecchio: 'ChIJZ7bcoqpWKhMR6ALnMOgKMUA',
  michelangelo: 'ChIJQzhmQ_dTKhMRGVENguFo97Q',
  sostanza: 'ChIJN60f96tWKhMRiZNBRkS36BM',
  hertzFlorence: 'ChIJO51zfK5WKhMR7ZhxlqHEIdM',
  greve: 'ChIJnZOBbBdLKhMRKejtxSA2oGw',
  coopGreve: 'ChIJGcM8HRdLKhMRmUQwbxH33tQ',
  villa: 'ChIJfd6d14JLKhMRPB6kTq5UryM',
  campo: 'ChIJsZ_y_7ksKhMRTxS_jhAzQ24',
  sienaDuomo: 'ChIJw6OmtLssKhMRRd5_XIUZ_VE',
  logge: 'ChIJa9D8NLcsKhMRCeun28mzFcw',
  sanGimignano: 'ChIJF0DdOz88KhMRMZvFD_xMMWE',
  dondoli: 'ChIJpzXXNj88KhMRp29xgCJnFTQ',
  antinori: 'ChIJ78nL_M5IKhMRShNYlBdmZOE',
  passignano: 'ChIJ67nz44FJKhMRARsnAuVBgp0',
  luccaWalls: 'ChIJJXXwzfWD1RIRmbnybFc_1Ck',
  poliBikes: 'ChIJ08_WM42D1RIRDjtE9Ui4CDc',
  santAntonio: 'ChIJz8Dhe4mD1RIRAAyl5-UNSh8',
  pisaTower: 'ChIJzYhOxKaR1RIRA_xU1bGp7DI',
  hotelPisa: 'ChIJFXbEH5-R1RIRtRiKgBI2dS0',
  hertzPisa: 'ChIJCfHRSdOT1RIRPeqScADBEXM',
  psa: 'ChIJ0bLwyYCR1RIRFzAOy-ElDHk',
  fra: 'ChIJeflCVHQLvUcRMfP4IU3YdIo',
  yyz: 'ChIJkdQtwEo5K4gRxQ4DxOldHbQ',
  borghese: 'ChIJq-bXVgRhLxMRv3vgOXaktBs',
  villaBorghese: 'ChIJj1M8HQJhLxMRRI6D_z18Pes',
  santAngelo: 'ChIJ0aTnEYeKJRMRiUF95xwRbDY',
  farmaciaRome: 'ChIJN8K7H1BgLxMRe5ljBTFpK-A',
  bambinoGesu: 'ChIJDY8LeUJgLxMR1VdZtjuE6m4',
  santaMariaNuova: 'ChIJJc9gv0hVKhMRmPXKUJNPB2k',
  farmaciaGreve: 'ChIJi5vLphdLKhMRZHI3P3giUkg',
  duomo: 'ChIJ9S_ivwNUKhMR9fGqh4RDkVU',
  boboli: 'ChIJl05zkFZRKhMRstkDO_cCDAQ',
  vivoli: 'ChIJg6kOnalWKhMRs-D-wrDp7a0',
  montepulciano: 'ChIJtXGSMhFcKRMRXvmp_O1iNKs',
  pienza: 'ChIJVYndwwlnKRMR19o8AqCLwz4',
  bagniSanFilippo: 'ChIJm97IcslrKRMRBDFISHvt9EA',
  monteriggioni: 'ChIJ1XKBAwAvKhMRCZVroDdC_jM',
  orvieto: 'ChIJ4RD6ZQbNLhMRrVSAPAV4RQU',
  rivoire: 'ChIJPcUoVgBUKhMR_EtWFBvqxII',
  tazza: 'ChIJxY4y7lFgLxMRTCTRu-sodxk',
  giolitti: 'ChIJe3P6nFFgLxMRB4GPokAKYTg',
} as const;

export const ITALY_NAME = 'Tuscany and Rome';

/** The first Friday in May at least a month away: spring, before the heat and the crowds. */
export function italyStart(today: Date): string {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const soonest = addDays(iso(today), 30);
  for (let year = today.getUTCFullYear(); ; year++) {
    const first = new Date(Date.UTC(year, 4, 1));
    const start = iso(new Date(Date.UTC(year, 4, 1 + ((5 - first.getUTCDay() + 7) % 7))));
    if (start >= soonest) return start;
  }
}

const DAYS: SampleCard[][] = [
  // Fri: fly overnight
  [
    { googlePlaceId: I.fco, startTime: '18:10', endTime: '08:25', confirmed: true,
      details: { title: 'Fly to Rome', named: true, airline: 'Example Air', flight_number: 'EX 210', origin_airport: 'Toronto Pearson (YYZ)', arriving_at: 'Rome Fiumicino (FCO)', confirmation: 'EXAMPLE9', notes: 'Seven seats in rows 24 and 25. Wheelchair assistance booked for Grandpa at both airports.', prep: "Grandma's pills in her carry-on, not the checked bag. Pyjamas for Lily." } },
  ],
  // Sat: land, transfer, rest
  [
    { leg: { from: I.fco, to: I.hotelRome, fromTitle: 'Fiumicino', toTitle: 'Hotel Raphaël', mode: 'drive' }, startTime: '09:30', endTime: '10:30',
      details: { notes: 'Private van for seven and the bags, booked. The driver waits at arrivals with a sign.' } },
    { googlePlaceId: I.hotelRome, startTime: '11:00', confirmed: true, dayDetails: { check_out: 4 },
      details: { confirmation: 'EXAMPLE10', notes: 'Three nights. Two family rooms and one double on the same floor, with the lift. Early check-in requested; they hold bags if the rooms are not ready.' } },
    { startTime: '13:00', endTime: '15:30', details: { title: 'Rest at the hotel', notes: 'Everyone naps. Nothing booked until the evening.' } },
    { googlePlaceId: I.navona, startTime: '17:00', endTime: '18:00', details: { notes: 'Two minutes from the hotel. Fountains and street painters; flat and easy for Grandpa.' } },
    { googlePlaceId: I.daFrancesco, startTime: '18:30', details: { recommended_by: 'Aunt Rosa', notes: 'Pizza for the first night. No bookings: go at opening with seven.' } },
  ],
  // Sun: the Colosseum
  [
    { googlePlaceId: I.colosseum, startTime: '09:00', endTime: '11:00', confirmed: true,
      details: { confirmation: 'EXAMPLE11', cost_per_person: 24, notes: 'Timed entry, 9 am, for seven. There is a lift to the second level; ask at the entrance.', prep: 'Hats and water. Little shade inside.' } },
    { googlePlaceId: I.forum, startTime: '11:00', endTime: '12:15', details: { notes: 'Same ticket. Grandma and Grandpa can sit it out at the café by the exit.' } },
    { googlePlaceId: I.taverna, startTime: '12:30', details: { notes: 'Lunch in Monti. Book a table for seven.' } },
    { startTime: '14:00', endTime: '16:30', details: { title: 'Rest at the hotel', notes: 'No pool in Rome, so the kids get screen time.' } },
    { googlePlaceId: I.trevi, startTime: '17:30', endTime: '18:00', details: { notes: 'Coins over the left shoulder. Busy, so hold Lily\'s hand.', prep: 'Euro coins for the fountain.' } },
    { googlePlaceId: I.gelatoTeatro, startTime: '18:15', details: { notes: 'Gelato before dinner. It is a holiday.' } },
    { googlePlaceId: I.armando, startTime: '19:30', confirmed: true, details: { confirmation: 'EXAMPLE12', notes: 'Table for seven at 7:30. Booked a month ahead.' } },
  ],
  // Mon: the Vatican
  [
    { googlePlaceId: I.vatican, startTime: '08:00', endTime: '11:00', confirmed: true,
      details: { confirmation: 'EXAMPLE13', cost_per_person: 25, notes: 'Early entry, 8 am, before the crowds. Wheelchairs are free at the entrance; ask for one for Grandpa.', prep: 'Shoulders and knees covered for everyone, or no Sistine Chapel.' } },
    { googlePlaceId: I.stPeters, startTime: '11:15', endTime: '12:15', details: { notes: 'Straight through from the chapel if the guard lets you, which saves the queue.' } },
    { googlePlaceId: I.pizzarium, startTime: '12:45', details: { notes: 'Pizza by the slice, standing up. Quick, then back for a rest.' } },
    { startTime: '14:00', endTime: '16:30', details: { title: 'Rest at the hotel' } },
    { googlePlaceId: I.pantheon, startTime: '17:00', endTime: '17:45', details: { cost_per_person: 5, notes: 'Look up at the hole in the roof.' } },
    { googlePlaceId: I.roscioli, startTime: '19:30', confirmed: true, details: { confirmation: 'EXAMPLE14', notes: 'The carbonara. Table for seven, booked.' } },
  ],
  // Tue: the train to Florence, the Uffizi
  [
    { leg: { from: I.termini, to: I.smn, fromTitle: 'Roma Termini', toTitle: 'Firenze Santa Maria Novella', mode: 'train' }, startTime: '10:10', endTime: '11:47', confirmed: true,
      details: { confirmation: 'EXAMPLE15', notes: 'Frecciarossa, coach 6, seats 1A to 4B. Seven tickets. Taxis to Termini at 9:30: two cars for seven and the bags.' } },
    { googlePlaceId: I.hotelFlorence, startTime: '12:30', confirmed: true, dayDetails: { check_out: 6 },
      details: { confirmation: 'EXAMPLE16', notes: 'Two nights, three rooms. Five minutes on foot from the Duomo; taxi from the station.' } },
    { googlePlaceId: I.bucaMario, startTime: '13:00', details: { notes: 'Lunch near the hotel.' } },
    { googlePlaceId: I.uffizi, startTime: '15:00', endTime: '17:00', confirmed: true,
      details: { confirmation: 'EXAMPLE17', cost_per_person: 26, notes: 'Timed entry, 3 pm. Botticelli first; the kids get a scavenger list.', prep: 'Print the kids\' scavenger list.' } },
    { googlePlaceId: I.sostanza, startTime: '19:30', confirmed: true, details: { confirmation: 'EXAMPLE18', notes: 'The butter chicken. Cash only.' } },
  ],
  // Wed: the David, the bridge, the view
  [
    { googlePlaceId: I.accademia, startTime: '09:00', endTime: '10:30', confirmed: true,
      details: { confirmation: 'EXAMPLE19', cost_per_person: 16, notes: 'Timed entry, 9 am. It is mostly the David, which is the point.' } },
    { googlePlaceId: I.mercato, startTime: '11:30', details: { notes: 'Lunch upstairs: everyone picks their own counter.' } },
    { googlePlaceId: I.ponteVecchio, startTime: '13:00', endTime: '13:45', details: { notes: 'Walk across, look at the gold shops, walk back.' } },
    { startTime: '14:00', endTime: '16:30', details: { title: 'Rest at the hotel', notes: 'Grandpa\'s knee. The kids can go to the Boboli with one parent.' } },
    { googlePlaceId: I.michelangelo, startTime: '18:30', endTime: '19:30', details: { notes: 'Sunset over the city. Two taxis up, walk down if the knees allow.' } },
  ],
  // Thu: the van, the villa
  [
    { googlePlaceId: I.hertzFlorence, startTime: '09:30', endTime: '10:00', confirmed: true, dayDetails: { drop_off: 10 },
      details: { title: 'Pick up the van', named: true, company: 'Hertz', car_class: 'Nine-seat van, 6 bags', drop_off_location: 'Pisa Airport', confirmation: 'EXAMPLE20', paid_total: 980, paid_currency: 'EUR', fuel_policy: 'Return it full', notes: 'One-way: picked up in Florence, returned at Pisa Airport. Two booster seats booked with it.', prep: "Both drivers' licences and the credit card in Dan's name." } },
    { leg: { from: I.hertzFlorence, to: I.greve, fromTitle: 'Florence', toTitle: 'Greve in Chianti', mode: 'drive' }, startTime: '10:00', endTime: '11:00',
      details: { notes: 'Under an hour. No long drives this trip: Grandma gets car sick.' } },
    { googlePlaceId: I.greve, startTime: '11:00', endTime: '12:30', details: { notes: 'The market square. Lunch at one of the cafés under the arches.' } },
    { googlePlaceId: I.coopGreve, startTime: '12:30', endTime: '13:15', details: { notes: 'Groceries for the villa: breakfast for seven, fruit, wine, pasta.' } },
    { leg: { from: I.greve, to: I.villa, fromTitle: 'Greve in Chianti', toTitle: 'Villa Vignamaggio', mode: 'drive' }, startTime: '13:30', endTime: '14:00' },
    { googlePlaceId: I.villa, startTime: '14:00', confirmed: true, dayDetails: { check_out: 9 },
      details: { confirmation: 'EXAMPLE21', notes: 'Three nights in the farmhouse: four bedrooms, the pool, a kitchen. The ground-floor room is for Grandma and Grandpa.' } },
    { startTime: '15:00', endTime: '18:00', details: { title: 'Pool afternoon', notes: 'Nobody goes anywhere.' } },
    { startTime: '19:00', details: { title: 'Dinner at the villa', notes: 'Pasta night. Kids set the table.' } },
  ],
  // Fri: Siena, then a cooking class at home
  [
    { leg: { from: I.villa, to: I.campo, fromTitle: 'Villa Vignamaggio', toTitle: 'Siena', mode: 'drive' }, startTime: '09:00', endTime: '10:00',
      details: { notes: 'Park at Il Duomo car park; it has a lift up into town.' } },
    { googlePlaceId: I.campo, startTime: '10:00', endTime: '11:00', details: { notes: 'The shell-shaped square. Coffee in the sun.' } },
    { googlePlaceId: I.sienaDuomo, startTime: '11:00', endTime: '12:15', confirmed: true, details: { confirmation: 'EXAMPLE22', cost_per_person: 15, notes: 'The striped cathedral and the library. Timed entry, 11 am.' } },
    { googlePlaceId: I.logge, startTime: '12:30', details: { notes: 'Lunch. Booked for seven.' } },
    { leg: { from: I.campo, to: I.villa, fromTitle: 'Siena', toTitle: 'Villa Vignamaggio', mode: 'drive' }, startTime: '14:30', endTime: '15:30' },
    { startTime: '17:00', endTime: '20:00', confirmed: true,
      details: { title: 'Cooking class at the villa', confirmation: 'EXAMPLE23', cost_per_person: 85, notes: 'A chef comes to us: fresh pasta and tiramisù, then we eat it. The kids roll the pasta.' } },
  ],
  // Sat: San Gimignano, the winery
  [
    { leg: { from: I.villa, to: I.sanGimignano, fromTitle: 'Villa Vignamaggio', toTitle: 'San Gimignano', mode: 'drive' }, startTime: '09:00', endTime: '10:00' },
    { googlePlaceId: I.sanGimignano, startTime: '10:00', endTime: '11:30', details: { notes: 'The town of towers. Flat at the top; the walk up from the car park is steep.' } },
    { googlePlaceId: I.dondoli, startTime: '11:30', details: { notes: 'Award-winning gelato. The saffron one.' } },
    { leg: { from: I.sanGimignano, to: I.villa, fromTitle: 'San Gimignano', toTitle: 'Villa Vignamaggio', mode: 'drive' }, startTime: '12:30', endTime: '13:30' },
    { googlePlaceId: I.antinori, startTime: '15:00', endTime: '16:30', confirmed: true,
      details: { confirmation: 'EXAMPLE24', cost_per_person: 50, notes: 'Tasting for the four adults. Grandma stays at the pool with the kids.' } },
    { googlePlaceId: I.passignano, startTime: '19:30', confirmed: true, details: { confirmation: 'EXAMPLE25', notes: 'The nice dinner, in the abbey village. Book ahead.' } },
  ],
  // Sun: Lucca, Pisa
  [
    { leg: { from: I.villa, to: I.luccaWalls, fromTitle: 'Villa Vignamaggio', toTitle: 'Lucca', mode: 'drive' }, startTime: '09:30', endTime: '11:00',
      details: { notes: 'The longest drive of the trip. A stop halfway for Grandma.' } },
    { googlePlaceId: I.poliBikes, startTime: '11:00', endTime: '12:30', details: { cost_per_person: 5, notes: 'Bikes and a tandem round the walls. Grandma and Grandpa take the bench by the gate.' } },
    { googlePlaceId: I.santAntonio, startTime: '12:45', details: { notes: 'Lunch inside the walls.' } },
    { leg: { from: I.luccaWalls, to: I.pisaTower, fromTitle: 'Lucca', toTitle: 'Pisa', mode: 'drive' }, startTime: '15:00', endTime: '15:45' },
    { googlePlaceId: I.pisaTower, startTime: '15:45', endTime: '17:00', details: { notes: 'Everyone holds it up for the photo. Nobody climbs.' } },
    { googlePlaceId: I.hotelPisa, startTime: '17:30', confirmed: true, dayDetails: { check_out: 10 },
      details: { confirmation: 'EXAMPLE26', notes: 'One night, ten minutes from the airport. Free parking for the van.' } },
  ],
  // Mon: home, via Frankfurt
  [
    { leg: { from: I.hotelPisa, to: I.hertzPisa, fromTitle: 'Hotel Bologna', toTitle: 'Pisa Airport', mode: 'drive' }, startTime: '07:00', endTime: '07:15' },
    { googlePlaceId: I.hertzPisa, startTime: '07:15', confirmed: true, dayDetails: { drop_off: 10 },
      details: { title: 'Return the van', named: true, company: 'Hertz', drop_off_location: 'Pisa Airport' } },
    { googlePlaceId: I.fra, startTime: '10:05', endTime: '11:40', confirmed: true,
      details: { title: 'Fly to Frankfurt', named: true, airline: 'Example Air', flight_number: 'EX 431', origin_airport: 'Pisa (PSA)', arriving_at: 'Frankfurt (FRA)', confirmation: 'EXAMPLE9', notes: 'Bags checked through to Toronto.' } },
    { googlePlaceId: I.yyz, startTime: '13:20', endTime: '15:50', confirmed: true,
      details: { title: 'Fly home to Toronto', named: true, airline: 'Example Air', flight_number: 'EX 300', origin_airport: 'Frankfurt (FRA)', arriving_at: 'Toronto Pearson (YYZ)', confirmation: 'EXAMPLE9', notes: 'An hour and forty minutes to change planes. Wheelchair assistance booked for Grandpa.' } },
  ],
];

const SAVED: SampleCard[] = [
  { googlePlaceId: I.farmaciaRome, details: { notes: 'Pharmacy round the corner from the hotel.' } },
  { googlePlaceId: I.bambinoGesu, details: { notes: "Children's hospital, saved just in case." } },
  { googlePlaceId: I.santaMariaNuova, details: { notes: 'Hospital in Florence, saved just in case.' } },
  { googlePlaceId: I.farmaciaGreve, details: { notes: 'Pharmacy near the villa.' } },
  { googlePlaceId: I.borghese, details: { notes: 'Bernini. Tickets sell out; only with a spare morning.' } },
  { googlePlaceId: I.villaBorghese, details: { notes: 'Rent a surrey bike for seven.' } },
  { googlePlaceId: I.santAngelo, details: { notes: 'The castle by the river.' } },
  { googlePlaceId: I.giolitti, details: { recommended_by: 'Aunt Rosa', notes: 'The other famous gelato.' } },
  { googlePlaceId: I.tazza, details: { notes: 'Granita di caffè, standing at the bar.' } },
  { googlePlaceId: I.duomo, details: { notes: '463 steps to the top: the parents and Ava only.' } },
  { googlePlaceId: I.boboli, details: { notes: 'For the kids during the rest afternoon.' } },
  { googlePlaceId: I.vivoli, sourceUrl: 'https://www.tiktok.com/tag/vivoli', details: { recommended_by: 'TikTok', notes: 'Gelato affogato.' } },
  { googlePlaceId: I.rivoire, details: { notes: 'Hot chocolate on the Piazza della Signoria.' } },
  { googlePlaceId: I.montepulciano, details: { notes: 'An hour and a half each way. Too far with Grandma, unless a free day turns up.' } },
  { googlePlaceId: I.pienza, details: { notes: 'Pecorino. Pair it with Montepulciano.' } },
  { googlePlaceId: I.bagniSanFilippo, sourceUrl: 'https://www.tiktok.com/tag/bagnisanfilippo', details: { recommended_by: 'TikTok', notes: 'Free hot springs in the woods. Rough path: not for Grandpa.' } },
  { googlePlaceId: I.monteriggioni, details: { notes: 'Walled village, twenty minutes from Siena.' } },
  { googlePlaceId: I.orvieto, details: { notes: 'Halfway between Rome and Florence, if we ever drive it.' } },
];

export const ITALY_SPEC: SampleSpec = {
  title: ITALY_NAME,
  destination: { name: 'Tuscany, Italy', lat: 43.4, lng: 11.2 },
  // The villa's own first Google photo, served live by the demo's photo route (app/demo/photo).
  cover: `/api/places/photo?place_id=demo-p-${I.villa}&index=0`,
  party: { size: 7, ages: [76, 74, 44, 42, 12, 9, 5] },
  days: DAYS,
  interested: SAVED,
  start: italyStart,
};
