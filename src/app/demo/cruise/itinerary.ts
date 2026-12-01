import type { SampleCard } from '@/lib/sampleTrip/itinerary';
import { addDays, type SampleSpec } from '@/lib/sampleTrip/plan';

// The front page's third example (1 Dec 2026): a Mediterranean cruise, Brennan's brief. Fly into
// Barcelona and out of Milan, so the two ends of the trip are different cities; a night in Barcelona
// before the ship; six ports and a day at sea; off in Venice; then two days on Lake Como. Two retired
// couples. It shows what a cruise needs from Roam: port cards (docks → all aboard), shore time with
// its own trains and drivers, the ship shaded on the week, and a land trip at the end.
// Real places (cruise/places.json, looked up on Google for this trip); the people, the ship and the
// bookings are made up.

export const P = {
  bcn: 'ChIJpY58hGSepBIR15tv-0LpK_M',
  hotelBcn: 'ChIJnyTG75aipBIRSWZ5epDlShs',
  sagrada: 'ChIJk_s92NyipBIRUMnDG8Kq2Js',
  casaBatllo: 'ChIJYUFLSe2ipBIRD04uni940kA',
  elNacional: 'ChIJM5FFbvKipBIRdWugDh577Ao',
  boqueria: 'ChIJAVoetfeipBIR1a1z3FTGCoY',
  bcnTerminal: 'ChIJl3fj3U-ipBIRhVdI-lchXPQ',
  marseillePort: 'ChIJv2lr99PByRIRiCp84tUWb0s',
  vieuxPort: 'ChIJKTeEocbAyRIRscOdGM86P30',
  notreDameGarde: 'ChIJ9Z24dsnAyRIR7S3utZVPJYk',
  calanques: 'ChIJmbiiNb_AyRIREMG7Llq-QXI',
  villefranchePort: 'ChIJD5CfHCnbzRIRaxeXbXtDZzk',
  eze: 'ChIJQUWvSWHDzRIRQJyX_aUZCAQ',
  monaco: 'ChIJK8yrdpLCzRIRIcD7wv9f-U8',
  laSpeziaPort: 'ChIJexiM3pX81BIRyoVsE389RzI',
  laSpeziaStation: 'ChIJ71xrYKD81BIREWuHLZ4yFh4',
  riomaggiore: 'ChIJ_9dBg4T61BIRa1_lWwkT2LU',
  vernazza: 'ChIJV2MEgyvw1BIRNeTbGUmHXbY',
  gamberoRosso: 'ChIJUfHKiyvw1BIRJ_wTEb80zzA',
  naplesPort: 'ChIJe3ObJ0YIOxMRx9tDxS7xIcI',
  garibaldi: 'ChIJ1-Kf3z0IOxMR98anBJ6stnw',
  pompeii: 'ChIJEW-iVwC9OxMRIYWE5dHpilo',
  pompeiiStation: 'ChIJqeIb2La8OxMRYtuj20pdF5c',
  michele: 'ChIJebC2jT8IOxMRQrZlcy2Xslo',
  kotorPort: 'ChIJKRaFSAMzTBMRvtcf7_1n_NA',
  kotorWalls: 'ChIJKwwM9RwzTBMRDBiyvyjF0LU',
  perast: 'ChIJtUVbXJA1TBMRqggoHM-P80o',
  splitPort: 'ChIJT_krRwBdNRMRLelbXoxGCEg',
  diocletian: 'ChIJT_xcU_5dNRMRMm9XaSXGGpI',
  konoba: 'ChIJlz4c1PhdNRMRSSxc5Z4l8U4',
  veniceTerminal: 'ChIJfRRvIrexfkcR-nyQoXUt5x4',
  varenna: 'ChIJh0CFNc8XhEcR7FqgbppXWFA',
  hotelVarenna: 'ChIJw84tEcQXhEcREZorFAZB2xY',
  varennaFerry: 'ChIJLwk4fsUXhEcRzu1BXLvDqvM',
  bellagio: 'ChIJPVoQ5P8XhEcRmT15TZYPUfQ',
  villaMelzi: 'ChIJUxJBkqgihEcRT-N1SFtIA2g',
  balbianello: 'ChIJf7_q2BgjhEcRlZDZBj_xdEw',
  vecchiaVarenna: 'ChIJocAWRsQXhEcR_Wek5_FSp5o',
  mxp: 'ChIJt6eEfHVhhkcR_n7HoFcK8aM',
  yyz: 'ChIJkdQtwEo5K4gRxQ4DxOldHbQ',
  parkGuell: 'ChIJq0HUUq6ipBIRWM6qGqALmok',
  nice: 'ChIJ0VoczFnQzRIR737WTal1fso',
  portofino: 'ChIJVVVVVcaf1BIR1pof684ymaE',
  amalfi: 'ChIJy2_bsYSVOxMR0Ugr2ptyZuo',
  dubrovnik: 'ChIJV0zVnDILTBMRkekZb2h93ZY',
  murano: 'ChIJk5aq4QOufkcRG_9yVn_-aQU',
  sanMarco: 'ChIJv2xSZNexfkcRBaKsgyfVEgo',
  farmaciaVarenna: 'ChIJfVgAPsQXhEcRyxGeNPsaXjA',
  bellagioGelato: 'ChIJyUCfhv8XhEcRLkEmT4QpqG4',
} as const;

export const CRUISE_NAME = 'Mediterranean cruise';
const SHIP = 'Example Odyssey';

/** The first Friday in September at least a month away: after the August crowds, still warm. */
export function cruiseStart(today: Date): string {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const soonest = addDays(iso(today), 30);
  for (let year = today.getUTCFullYear(); ; year++) {
    const first = new Date(Date.UTC(year, 8, 1));
    const start = iso(new Date(Date.UTC(year, 8, 1 + ((5 - first.getUTCDay() + 7) % 7))));
    if (start >= soonest) return start;
  }
}

const DAYS: SampleCard[][] = [
  // Fri: fly overnight to Barcelona
  [
    { googlePlaceId: P.bcn, startTime: '19:00', endTime: '09:10', confirmed: true,
      details: { title: 'Fly to Barcelona', named: true, airline: 'Example Air', flight_number: 'EX 650', origin_airport: 'Toronto Pearson (YYZ)', arriving_at: 'Barcelona El Prat (BCN)', confirmation: 'EXAMPLE30', notes: 'Two pairs of seats, rows 18 and 19. A day early on purpose: if a bag goes missing, it has a day to catch up before the ship.', prep: 'Cruise documents, the luggage tags printed, and swimsuits in the carry-on.' } },
  ],
  // Sat: Barcelona, a day before the ship
  [
    { leg: { from: P.bcn, to: P.hotelBcn, fromTitle: 'Barcelona airport', toTitle: 'Hotel Casa Fuster', mode: 'drive' }, startTime: '09:45', endTime: '10:30',
      details: { notes: 'Taxi rank outside arrivals. About €40.' } },
    { googlePlaceId: P.hotelBcn, startTime: '11:00', confirmed: true, dayDetails: { check_out: 2 },
      details: { confirmation: 'EXAMPLE31', notes: 'One night, two rooms. They hold the bags until the rooms are ready and keep them again tomorrow until the ship.' } },
    { startTime: '12:00', endTime: '14:30', details: { title: 'Nap', notes: 'Overnight flight. Nothing before three.' } },
    { googlePlaceId: P.casaBatllo, startTime: '15:00', endTime: '16:15', confirmed: true, details: { confirmation: 'EXAMPLE32', cost_per_person: 35, notes: 'Timed entry, 3 pm. Five minutes from the hotel.' } },
    { googlePlaceId: P.sagrada, startTime: '17:30', endTime: '19:00', confirmed: true, details: { confirmation: 'EXAMPLE33', cost_per_person: 36, notes: 'Timed entry, 5:30 pm, when the light comes through the west windows. Towers not included.' } },
    { googlePlaceId: P.elNacional, startTime: '20:30', details: { notes: 'Dinner is late here. Four restaurants in one; no booking for the tapas bar.' } },
  ],
  // Sun: the market, then the ship
  [
    { googlePlaceId: P.boqueria, startTime: '09:30', endTime: '11:00', details: { notes: 'Breakfast at the counters. Jamón and fresh juice.' } },
    { leg: { from: P.hotelBcn, to: P.bcnTerminal, fromTitle: 'Hotel Casa Fuster', toTitle: 'Barcelona port', mode: 'drive' }, startTime: '12:15', endTime: '12:45',
      details: { notes: 'Big taxi for four and the bags. Ask for Terminal A.' } },
    { googlePlaceId: P.bcnTerminal, startTime: '13:00', confirmed: true,
      details: { title: `Board the ${SHIP}`, named: true, confirmation: 'EXAMPLE34', notes: 'Boarding from 1 pm; all aboard by 5; the ship sails at 6. Cabins 9214 and 9216, balconies side by side. Bags go at the curb and turn up at the cabin by dinner.', prep: 'Passports and the boarding passes in hand, not in the suitcase. Medication in the day bag.' } },
    { startTime: '17:30', endTime: '18:30', details: { title: 'Sail away, deck 14', notes: 'Watch Barcelona go. The bar opens at five.' } },
    { startTime: '19:30', details: { title: 'Dinner in the main dining room', notes: 'Second sitting, table 212 for four, every night.' } },
  ],
  // Mon: Marseille
  [
    { googlePlaceId: P.marseillePort, startTime: '08:00', endTime: '16:30', details: { notes: 'The shuttle bus to the Old Port runs every 20 minutes from the terminal.' } },
    { googlePlaceId: P.vieuxPort, startTime: '09:00', endTime: '10:15', details: { notes: 'The fish market on the quay, mornings only.' } },
    { googlePlaceId: P.notreDameGarde, startTime: '10:30', endTime: '12:00', details: { notes: 'The little tourist train goes up from the Old Port. Best view of the city.' } },
    { googlePlaceId: P.calanques, startTime: '13:30', endTime: '15:30', confirmed: true, details: { confirmation: 'EXAMPLE35', cost_per_person: 39, notes: 'Two hours by boat along the cliffs. Back at the Old Port by 3:30, the ship by 4:15.', prep: 'Sunscreen and a jacket: the sea breeze is cold.' } },
  ],
  // Tue: the Riviera
  [
    { googlePlaceId: P.villefranchePort, startTime: '07:00', endTime: '18:00', details: { notes: 'A tender port: small boats ashore. Tender tickets in the theatre from 7.' } },
    { leg: { from: P.villefranchePort, to: P.eze, fromTitle: 'Villefranche-sur-Mer', toTitle: 'Èze', mode: 'drive' }, startTime: '08:30', endTime: '09:00', confirmed: true,
      details: { confirmation: 'EXAMPLE36', notes: 'Private driver for the day, booked: Riviera Drivers, a van for four. He waits at the tender pier with a sign.', paid_total: 420, paid_currency: 'EUR' } },
    { googlePlaceId: P.eze, startTime: '09:00', endTime: '11:00', details: { notes: 'The village on the rock. Steep lanes; the garden at the top is worth it.' } },
    { leg: { from: P.eze, to: P.monaco, fromTitle: 'Èze', toTitle: 'Monaco', mode: 'drive' }, startTime: '11:15', endTime: '11:45' },
    { googlePlaceId: P.monaco, startTime: '12:00', endTime: '15:00', details: { notes: 'The changing of the guard at 11:55, then lunch in the old town.' } },
    { leg: { from: P.monaco, to: P.villefranchePort, fromTitle: 'Monaco', toTitle: 'Villefranche-sur-Mer', mode: 'drive' }, startTime: '15:30', endTime: '16:15', details: { notes: 'Last tender at 5:30. Back early, not late.' } },
  ],
  // Wed: the Cinque Terre
  [
    { googlePlaceId: P.laSpeziaPort, startTime: '07:00', endTime: '19:00', details: { notes: 'Ten minutes on foot from the ship to the station.' } },
    { leg: { from: P.laSpeziaStation, to: P.riomaggiore, fromTitle: 'La Spezia Centrale', toTitle: 'Riomaggiore', mode: 'train' }, startTime: '08:30', endTime: '08:45', confirmed: true,
      details: { confirmation: 'EXAMPLE37', cost_per_person: 29, notes: 'Cinque Terre Card: every train between the villages, all day.' } },
    { startTime: '09:00', endTime: '10:45', details: { title: 'Riomaggiore', notes: 'The colourful harbour and the coffee bars above it.' } },
    { leg: { from: P.riomaggiore, to: P.vernazza, fromTitle: 'Riomaggiore', toTitle: 'Vernazza', mode: 'train' }, startTime: '11:00', endTime: '11:20' },
    { googlePlaceId: P.vernazza, startTime: '11:30', endTime: '12:30', details: { notes: 'The prettiest of the five. Climb to the castle tower for the photo.' } },
    { googlePlaceId: P.gamberoRosso, startTime: '12:30', details: { notes: 'Lunch on the square. Trofie al pesto.' } },
    { leg: { from: P.vernazza, to: P.laSpeziaStation, fromTitle: 'Vernazza', toTitle: 'La Spezia Centrale', mode: 'train' }, startTime: '15:30', endTime: '16:00', details: { notes: 'Trains are full in the afternoon; let one pass if you must.' } },
  ],
  // Thu: Naples and Pompeii
  [
    { googlePlaceId: P.naplesPort, startTime: '07:00', endTime: '18:00', details: { notes: 'The port is in town. Watch your bags on the train.' } },
    { leg: { from: P.garibaldi, to: P.pompeiiStation, fromTitle: 'Napoli Garibaldi', toTitle: 'Pompei Scavi', mode: 'train' }, startTime: '08:30', endTime: '09:10',
      details: { notes: 'Circumvesuviana, the Sorrento line. Taxi from the ship to Garibaldi first, 15 minutes.' } },
    { googlePlaceId: P.pompeii, startTime: '09:30', endTime: '13:00', confirmed: true,
      details: { confirmation: 'EXAMPLE38', cost_per_person: 22, notes: 'Timed entry at Porta Marina, 9:30. A guide for two hours, then on our own.', prep: 'Hats, water, and shoes for old stone streets. No shade.' } },
    { leg: { from: P.pompeiiStation, to: P.garibaldi, fromTitle: 'Pompei Scavi', toTitle: 'Napoli Garibaldi', mode: 'train' }, startTime: '13:15', endTime: '13:55' },
    { googlePlaceId: P.michele, startTime: '14:15', details: { notes: 'The pizza from Eat Pray Love. Two kinds only, both right.' } },
  ],
  // Fri: a day at sea
  [
    { startTime: '08:00', details: { title: 'Day at sea', notes: 'Nothing to catch, nowhere to be.' } },
    { startTime: '10:00', endTime: '12:00', confirmed: true, details: { title: 'Spa morning', confirmation: 'EXAMPLE39', cost_per_person: 120, notes: 'Thermal suite and a massage, deck 12. Booked on the first day, before it filled.' } },
    { startTime: '15:00', endTime: '16:00', details: { title: 'Trivia in the lounge', notes: 'Team name: The Okafor-Nguyens.' } },
    { startTime: '19:30', confirmed: true, details: { title: 'Steakhouse dinner', confirmation: 'EXAMPLE40', cost_per_person: 65, notes: 'The one night off from the dining room. Deck 5, dress up.' } },
  ],
  // Sat: Kotor
  [
    { googlePlaceId: P.kotorPort, startTime: '08:00', endTime: '15:30', details: { notes: 'The sail in through the bay at 6:30 is the best part. Be on deck.' } },
    { googlePlaceId: P.kotorWalls, startTime: '08:30', endTime: '10:30', details: { notes: '1,350 steps to the fortress: Tom and Ade only. Grace and Bisi take the old town and meet at the cathedral.', prep: 'Go early, before the heat. Water, and €15 cash for the entry.' } },
    { leg: { from: P.kotorPort, to: P.perast, fromTitle: 'Kotor', toTitle: 'Perast', mode: 'drive' }, startTime: '11:00', endTime: '11:30', details: { notes: 'Taxi along the bay, agree the price first.' } },
    { googlePlaceId: P.perast, startTime: '11:45', endTime: '13:00', details: { cost_per_person: 5, notes: 'A little boat out to the church on its man-made island.' } },
    { leg: { from: P.perast, to: P.kotorPort, fromTitle: 'Perast', toTitle: 'Kotor', mode: 'drive' }, startTime: '13:30', endTime: '14:00' },
  ],
  // Sun: Split
  [
    { googlePlaceId: P.splitPort, startTime: '08:00', endTime: '17:30', details: { notes: 'Docked right at the old town.' } },
    { googlePlaceId: P.diocletian, startTime: '09:00', endTime: '11:00', confirmed: true, details: { confirmation: 'EXAMPLE41', cost_per_person: 25, notes: 'Walking tour, meet at the Golden Gate. The cellars are where they filmed Game of Thrones.' } },
    { googlePlaceId: P.konoba, startTime: '12:30', details: { notes: 'Grilled fish and Croatian wine. Book ahead.' } },
    { startTime: '14:00', endTime: '16:30', details: { title: 'Free afternoon', notes: 'The Riva promenade, a swim at Bačvice beach, or back aboard to pack: bags out by 10 tonight.' } },
  ],
  // Mon: off in Venice, train to Lake Como
  [
    { googlePlaceId: P.veniceTerminal, startTime: '07:30', confirmed: true,
      details: { title: `Disembark the ${SHIP}`, named: true, notes: 'Our group is off at 7:30. Bags are in the terminal hall, sorted by tag colour: ours is green 6.' } },
    { leg: { from: P.veniceTerminal, to: P.varenna, fromTitle: 'Venice port', toTitle: 'Varenna', mode: 'train' }, startTime: '08:30', endTime: '13:50', confirmed: true,
      details: { confirmation: 'EXAMPLE42', notes: 'People mover to Piazzale Roma, then the train from Santa Lucia, change in Milan Centrale. First class, four seats together.' } },
    { googlePlaceId: P.hotelVarenna, startTime: '14:30', confirmed: true, dayDetails: { check_out: 12 },
      details: { confirmation: 'EXAMPLE43', notes: 'Two nights, two lake-view rooms. Breakfast on the terrace.' } },
    { googlePlaceId: P.vecchiaVarenna, startTime: '19:30', confirmed: true, details: { confirmation: 'EXAMPLE44', notes: 'Table on the water for four.' } },
  ],
  // Tue: Lake Como by boat
  [
    { leg: { from: P.varennaFerry, to: P.bellagio, fromTitle: 'Varenna', toTitle: 'Bellagio', mode: 'train' }, startTime: '09:30', endTime: '09:50',
      details: { notes: 'The ferry, every half hour. Buy the all-day central lake ticket at the pier.' } },
    { googlePlaceId: P.villaMelzi, startTime: '10:00', endTime: '11:30', details: { cost_per_person: 10, notes: 'Gardens along the water, ten minutes on foot from the pier.' } },
    { startTime: '11:45', endTime: '12:45', details: { title: 'Lunch in Bellagio', notes: 'Anywhere on the lanes above the pier.' } },
    { leg: { from: P.bellagio, to: P.balbianello, fromTitle: 'Bellagio', toTitle: 'Villa del Balbianello', mode: 'train' }, startTime: '13:00', endTime: '13:45' },
    { googlePlaceId: P.balbianello, startTime: '14:00', endTime: '15:30', confirmed: true, details: { confirmation: 'EXAMPLE45', cost_per_person: 25, notes: 'The villa from Star Wars and Casino Royale. The water taxi from Lenno is easier than the path.' } },
    { leg: { from: P.balbianello, to: P.varennaFerry, fromTitle: 'Villa del Balbianello', toTitle: 'Varenna', mode: 'train' }, startTime: '16:00', endTime: '17:00' },
  ],
  // Wed: home from Milan
  [
    { leg: { from: P.hotelVarenna, to: P.mxp, fromTitle: 'Hotel Royal Victoria', toTitle: 'Milan Malpensa', mode: 'drive' }, startTime: '07:30', endTime: '09:00', confirmed: true,
      details: { confirmation: 'EXAMPLE46', notes: 'Private car, booked through the hotel. Easier than two trains with the bags.', paid_total: 230, paid_currency: 'EUR' } },
    { googlePlaceId: P.yyz, startTime: '11:40', endTime: '14:30', confirmed: true,
      details: { title: 'Fly home to Toronto', named: true, airline: 'Example Air', flight_number: 'EX 841', origin_airport: 'Milan Malpensa (MXP)', arriving_at: 'Toronto Pearson (YYZ)', confirmation: 'EXAMPLE30', notes: 'Same booking as the flight out: open jaw, into Barcelona and home from Milan.' } },
  ],
];

const SAVED: SampleCard[] = [
  { googlePlaceId: P.parkGuell, details: { notes: 'Needs a timed ticket. Only if we land early.' } },
  { googlePlaceId: P.nice, details: { notes: 'Twenty minutes from Villefranche, if the driver falls through.' } },
  { googlePlaceId: P.portofino, details: { notes: 'An hour from La Spezia by boat. The other way to spend that day.' } },
  { googlePlaceId: P.amalfi, details: { recommended_by: 'Grace\'s sister', notes: 'The ship\'s Amalfi Coast tour, if Pompeii sells out.' } },
  { googlePlaceId: P.dubrovnik, details: { notes: 'Not a stop on this ship. Next time.' } },
  { googlePlaceId: P.sanMarco, details: { notes: 'Venice on the way through, if the train allows an hour.' } },
  { googlePlaceId: P.murano, details: { notes: 'Glass blowing. Another Venice day.' } },
  { googlePlaceId: P.bellagioGelato, sourceUrl: 'https://www.tiktok.com/tag/bellagio', details: { recommended_by: 'TikTok', notes: 'The pistachio.' } },
  { googlePlaceId: P.farmaciaVarenna, details: { notes: 'Pharmacy in Varenna, saved just in case.' } },
];

export const CRUISE_SPEC: SampleSpec = {
  title: CRUISE_NAME,
  destination: { name: 'Mediterranean Sea', lat: 41.9, lng: 9.0 },
  cover: `/api/places/photo?place_id=demo-p-${P.vernazza}&index=0`,
  party: { size: 4, ages: [63, 61, 60, 58] },
  days: DAYS,
  interested: SAVED,
  start: cruiseStart,
};
