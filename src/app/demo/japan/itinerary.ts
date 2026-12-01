import type { SampleCard } from '@/lib/sampleTrip/itinerary';
import { addDays, type SampleSpec } from '@/lib/sampleTrip/plan';

// The front page's fourth example (1 Dec 2026): a bachelor trip to Japan, Brennan's brief ("a place
// that highlights how the app helps"). Eight friends flying in from Toronto, Vancouver and New York on
// three different flights, and home the same way: each flight carries only the people on it. Tokyo,
// then the bullet train to Kyoto and Osaka. Timed tickets for eight, booking deadlines, a sumo
// tournament, one secret from the groom. Real places (japan/places.json); people and bookings are
// made up. Google has no train timetables for Japan, so the train legs' ways are written by hand
// (japan/routes.json), the way the app saves them.

export const P = {
  hnd: 'ChIJEzipOlRhGGAR3-3UwuMqAnI',
  hotelShinjuku: 'ChIJF-U1JdiMGGARaay7KIrrtZ0',
  omoide: 'ChIJP9eKBdeMGGAR0zzBXJNVj5A',
  goldenGai: 'ChIJr7mGZdmMGGARjxoMFeHApXE',
  tsukiji: 'ChIJW2cLzSGLGGARXAKXv6EkbqI',
  teamlab: 'ChIJSeco5wiJGGARItbTS8lQ5G0',
  streetKart: 'ChIJYYbkV12KGGARQcfbWjrYrpo',
  shibuyaSky: 'ChIJ4Rr2JWiLGGARcyRSHuZ-9G8',
  shibuyaCrossing: 'ChIJK9EM68qLGGARacmu4KJj5SA',
  gonpachi: 'ChIJEwlemnqLGGARhwMuRpwpkBI',
  karaoke: 'ChIJ9fvGqKmMGGARMl8j1JuabWk',
  sumo: 'ChIJGeu4VDWJGGARdPoda8d8I3A',
  ichiran: 'ChIJOWucdKiMGGARbppa4b4CKA8',
  sensoji: 'ChIJ8T1GpMGOGGARDYGSgpooDWw',
  tokyoStation: 'ChIJC3Cf2PuLGGAROO00ukl8JwA',
  kyotoStation: 'ChIJ7wKLka4IAWARCByidG5EGrY',
  fushimi: 'ChIJIW0uPRUPAWAR6eI6dRzKGns',
  shinOsaka: 'ChIJSc4SbDnkAGARz3YQv-DE1zs',
  hotelOsaka: 'ChIJA0zO7hPnAGARHooEfgZ_MsY',
  dotonbori: 'ChIJ_fmKgRPnAGARkKWLtCYTu7g',
  kobeBeef: 'ChIJyW7UIRXnAGARnnWtyiPd6Io',
  usj: 'ChIJXeLVg9DgAGARqlIyMCX-BTY',
  kuromon: 'ChIJXSJB5UHnAGARQcEjvngsHaw',
  kix: 'ChIJ9_rNIxO5AGARiI-QjZ-ncfE',
  yyz: 'ChIJkdQtwEo5K4gRxQ4DxOldHbQ',
  yvr: 'ChIJm6MnhjQLhlQRhIA0hqzMaLo',
  jfk: 'ChIJR0lA1VBmwokR8BGfSBOyT-w',
  kabukicho: 'ChIJP6oqgv2NGGARqV5VFswMftQ',
  meijiJingu: 'ChIJ5SZMmreMGGARcz8QSTiJyo8',
  superPotato: 'ChIJcUJuHqeOGGARd-7iN1Ijt2k',
  spaLaqua: 'ChIJLbAlbziMGGARS9gqG4EcHJc',
  nara: 'ChIJYWCMvZY5AWARVnREV_OsbPk',
  osakaCastle: 'ChIJ_TooXM3gAGARQR6hXH3QAQ8',
  benfiddich: 'ChIJZUTGW9GMGGAROJ7G4sU221Q',
  donki: 'ChIJr4J6pKmMGGARdQLOgrzToH4',
  pharmacyTokyo: 'ChIJIagiakKNGGARluB1ee3Zzyk',
  hospitalTokyo: 'ChIJ0YBD-xa6JhURSA3pagElbwc',
  takoyaki: 'ChIJY971B2vnAGAR9orLBLBsj8Y',
} as const;

export const JAPAN_NAME = "Marcus's bachelor, Japan";

// Who flies where: indexes into the trip's travellers (japan/fixtures FRIENDS).
const TORONTO = [0, 1, 2, 3], VANCOUVER = [4, 5], NEW_YORK = [6, 7];

/** The second Wednesday in May at least a month away: the May sumo tournament is on that weekend. */
export function japanStart(today: Date): string {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const soonest = addDays(iso(today), 30);
  for (let year = today.getUTCFullYear(); ; year++) {
    const first = new Date(Date.UTC(year, 4, 1));
    const start = iso(new Date(Date.UTC(year, 4, 1 + ((3 - first.getUTCDay() + 7) % 7) + 7)));
    if (start >= soonest) return start;
  }
}

const DAYS: SampleCard[][] = [
  // Wed: three flights out
  [
    { googlePlaceId: P.hnd, startTime: '12:00', endTime: '15:30', confirmed: true,
      details: { title: 'Fly to Tokyo (New York)', named: true, airline: 'Example Air', flight_number: 'EX 101', origin_airport: 'New York JFK (JFK)', arriving_at: 'Tokyo Haneda (HND)', confirmation: 'EXAMPLE60', who: NEW_YORK, notes: 'Omar and Luca. Lands first: they get the hotel keys.' } },
    { googlePlaceId: P.hnd, startTime: '13:30', endTime: '16:00', confirmed: true,
      details: { title: 'Fly to Tokyo (Toronto)', named: true, airline: 'Example Air', flight_number: 'EX 11', origin_airport: 'Toronto Pearson (YYZ)', arriving_at: 'Tokyo Haneda (HND)', confirmation: 'EXAMPLE61', who: TORONTO, notes: 'Marcus, Jordan, Dev and Chris. Thirteen hours: sleep for the second half.', prep: 'Download the Suica card into your phone wallet before you board.' } },
    { googlePlaceId: P.hnd, startTime: '16:30', endTime: '18:40', confirmed: true,
      details: { title: 'Fly to Tokyo (Vancouver)', named: true, airline: 'Example Air', flight_number: 'EX 31', origin_airport: 'Vancouver (YVR)', arriving_at: 'Tokyo Haneda (HND)', confirmation: 'EXAMPLE62', who: VANCOUVER, notes: 'Ethan and Kenji. Last in: meet everyone in Golden Gai.' } },
  ],
  // Thu: land, Shinjuku at night
  [
    { leg: { from: P.hnd, to: P.hotelShinjuku, fromTitle: 'Haneda', toTitle: 'Hotel Gracery Shinjuku', mode: 'train' }, startTime: '17:00', endTime: '18:00',
      details: { notes: 'Keikyu line to Shinagawa, then the JR Yamanote to Shinjuku. Tap the Suica; no tickets.' } },
    { googlePlaceId: P.hotelShinjuku, startTime: '18:15', confirmed: true, dayDetails: { check_out: 4 },
      details: { confirmation: 'EXAMPLE63', notes: 'Three nights, four twin rooms on the 25th floor. The Godzilla head is on the terrace outside our rooms.' } },
    { googlePlaceId: P.omoide, startTime: '20:00', details: { notes: 'Yakitori in the smoky alley. Six seats per place: split up and swap.' } },
    { googlePlaceId: P.goldenGai, startTime: '22:00', details: { notes: 'Tiny bars, a cover charge each. Vancouver meets us here.' } },
  ],
  // Fri: the big Tokyo day
  [
    { googlePlaceId: P.tsukiji, startTime: '08:30', endTime: '10:00', details: { notes: 'Breakfast walking around: tamagoyaki, tuna, strawberries.' } },
    { googlePlaceId: P.teamlab, startTime: '10:30', endTime: '12:30', confirmed: true, details: { confirmation: 'EXAMPLE64', cost_per_person: 38, notes: 'Timed entry, 10:30, eight tickets. You walk through water: wear shorts.' } },
    { googlePlaceId: P.streetKart, startTime: '14:00', endTime: '16:00', confirmed: true,
      details: { confirmation: 'EXAMPLE65', cost_per_person: 95, notes: 'Go-karts through the streets in costumes. The surprise: Marcus does not know.', prep: 'Everyone brings their International Driving Permit, or they will not let you drive.' } },
    { googlePlaceId: P.shibuyaSky, startTime: '17:40', endTime: '18:40', confirmed: true, details: { confirmation: 'EXAMPLE66', cost_per_person: 25, notes: 'Timed entry at sunset. Bags in the lockers; nothing loose on the roof.' } },
    { googlePlaceId: P.shibuyaCrossing, startTime: '18:45', endTime: '19:00', details: { notes: 'Cross it once, for the video.' } },
    { googlePlaceId: P.gonpachi, startTime: '19:30', confirmed: true, details: { confirmation: 'EXAMPLE67', cost_per_person: 60, notes: 'The Kill Bill restaurant. Table for eight upstairs, set menu.' } },
    { googlePlaceId: P.karaoke, startTime: '22:00', endTime: '00:00', confirmed: true, details: { confirmation: 'EXAMPLE68', cost_per_person: 30, notes: 'Private room for eight, two hours, drinks included. Marcus opens.' } },
  ],
  // Sat: temples and sumo
  [
    { googlePlaceId: P.sensoji, startTime: '10:00', endTime: '11:30', details: { notes: 'Late start on purpose. Fortune sticks at the main hall.' } },
    { googlePlaceId: P.sumo, startTime: '13:30', endTime: '18:00', confirmed: true,
      details: { confirmation: 'EXAMPLE69', cost_per_person: 110, notes: 'May tournament, day 7. Two box seats for four each. The top wrestlers come on after 4.', prep: 'Shoes off in the box seats. Buy bento in the arena.' } },
    { googlePlaceId: P.ichiran, startTime: '19:30', details: { notes: 'Ramen in your own booth. A queue, but it moves.' } },
  ],
  // Sun: bullet train, Kyoto, Osaka
  [
    { leg: { from: P.tokyoStation, to: P.kyotoStation, fromTitle: 'Tokyo Station', toTitle: 'Kyoto Station', mode: 'train' }, startTime: '08:30', endTime: '10:45', confirmed: true,
      details: { confirmation: 'EXAMPLE70', cost_per_person: 95, notes: 'Nozomi, car 7, seats 10A to 11E: two rows of four. Seats E for Mount Fuji on the right.', prep: 'Bags in the space behind the last row; book it with the seat.' } },
    { leg: { from: P.kyotoStation, to: P.fushimi, fromTitle: 'Kyoto Station', toTitle: 'Fushimi Inari', mode: 'train' }, startTime: '11:15', endTime: '11:30',
      details: { notes: 'Lockers at Kyoto Station for the bags first.' } },
    { googlePlaceId: P.fushimi, startTime: '11:30', endTime: '13:30', details: { notes: 'The red gates up the mountain. Most people turn back at the halfway lookout.' } },
    { leg: { from: P.kyotoStation, to: P.shinOsaka, fromTitle: 'Kyoto Station', toTitle: 'Shin-Osaka', mode: 'train' }, startTime: '14:30', endTime: '14:45' },
    { leg: { from: P.shinOsaka, to: P.hotelOsaka, fromTitle: 'Shin-Osaka', toTitle: 'Cross Hotel Osaka', mode: 'train' }, startTime: '15:00', endTime: '15:30' },
    { googlePlaceId: P.hotelOsaka, startTime: '15:30', confirmed: true, dayDetails: { check_out: 6 },
      details: { confirmation: 'EXAMPLE71', notes: 'Two nights, four rooms. Two minutes from Dotonbori.' } },
    { googlePlaceId: P.dotonbori, startTime: '18:00', endTime: '19:30', details: { notes: 'The neon canal. Takoyaki from a stand, the Glico sign photo.' } },
    { googlePlaceId: P.kobeBeef, startTime: '20:00', confirmed: true, details: { confirmation: 'EXAMPLE72', cost_per_person: 140, notes: 'The big dinner. Teppanyaki counter for eight, on the groom.' } },
  ],
  // Mon: Super Nintendo World
  [
    { googlePlaceId: P.usj, startTime: '08:30', endTime: '18:00', confirmed: true,
      details: { confirmation: 'EXAMPLE73', cost_per_person: 180, notes: 'Express Pass 4 with timed entry to Super Nintendo World at 10:20, and Mario Kart. Get there before opening.', prep: 'Power-up bands, bought ahead: they work the games in the park.' } },
    { googlePlaceId: P.takoyaki, startTime: '19:30', details: { notes: 'Easy dinner. Everyone is tired.' } },
  ],
  // Tue: home, three ways
  [
    { googlePlaceId: P.kuromon, startTime: '09:00', endTime: '10:30', details: { notes: 'Last breakfast: grilled scallops and wagyu skewers.' } },
    { leg: { from: P.hotelOsaka, to: P.kix, fromTitle: 'Cross Hotel Osaka', toTitle: 'Kansai Airport', mode: 'train' }, startTime: '11:00', endTime: '12:00',
      details: { notes: 'Nankai Rapi:t from Namba, reserved seats. Leave the bags at the hotel until 10:45.' } },
    { googlePlaceId: P.jfk, startTime: '14:30', endTime: '13:30', confirmed: true,
      details: { title: 'Fly home (New York)', named: true, airline: 'Example Air', flight_number: 'EX 102', origin_airport: 'Osaka Kansai (KIX)', arriving_at: 'New York JFK (JFK)', confirmation: 'EXAMPLE60', who: NEW_YORK } },
    { googlePlaceId: P.yyz, startTime: '15:30', endTime: '14:15', confirmed: true,
      details: { title: 'Fly home (Toronto)', named: true, airline: 'Example Air', flight_number: 'EX 12', origin_airport: 'Osaka Kansai (KIX)', arriving_at: 'Toronto Pearson (YYZ)', confirmation: 'EXAMPLE61', who: TORONTO } },
    { googlePlaceId: P.yvr, startTime: '17:00', endTime: '10:30', confirmed: true,
      details: { title: 'Fly home (Vancouver)', named: true, airline: 'Example Air', flight_number: 'EX 32', origin_airport: 'Osaka Kansai (KIX)', arriving_at: 'Vancouver (YVR)', confirmation: 'EXAMPLE62', who: VANCOUVER } },
  ],
];

const SAVED: SampleCard[] = [
  { googlePlaceId: P.benfiddich, details: { recommended_by: 'Jordan', notes: 'Ten seats. The cocktails are made from things he grows.' } },
  { googlePlaceId: P.kabukicho, details: { notes: 'The new tower: arcade, food hall, cinema.' } },
  { googlePlaceId: P.donki, sourceUrl: 'https://www.tiktok.com/tag/donquijote', details: { recommended_by: 'TikTok', notes: 'Everything store, open all night. Snacks for the train.' } },
  { googlePlaceId: P.superPotato, details: { notes: 'Retro video games in Akihabara.' } },
  { googlePlaceId: P.meijiJingu, details: { notes: 'A quiet hour in the forest, if anyone needs one.' } },
  { googlePlaceId: P.spaLaqua, details: { notes: 'Hot baths for the morning after karaoke. Tattoos must be covered.' } },
  { googlePlaceId: P.osakaCastle, details: { notes: 'If USJ sells out.' } },
  { googlePlaceId: P.nara, details: { notes: 'The bowing deer. Half a day from Osaka.' } },
  { googlePlaceId: P.pharmacyTokyo, details: { notes: 'Pharmacy by the hotel.' } },
  { googlePlaceId: P.hospitalTokyo, details: { notes: 'English-speaking hospital, saved just in case.' } },
];

export const JAPAN_SPEC: SampleSpec = {
  title: JAPAN_NAME,
  destination: { name: 'Tokyo and Osaka, Japan', lat: 35.0, lng: 137.5 },
  cover: `/api/places/photo?place_id=demo-p-${P.dotonbori}&index=0`,
  party: { size: 8, ages: [32, 33, 31, 32, 34, 31, 33, 32] },
  days: DAYS,
  interested: SAVED,
  start: japanStart,
};
