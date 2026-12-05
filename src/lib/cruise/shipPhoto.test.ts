import { describe, it, expect } from "vitest";
import { keywords, pickCommonsPhoto, pickShipPhoto } from "./shipPhoto";

// What Commons answered for "Silver Spirit" ship (5 Dec 2026), trimmed.
const img = (index: number, title: string, width = 2592, height = 1944) => ({
  index, title,
  imageinfo: [{ thumburl: `https://upload.wikimedia.org/thumb/${index}.jpg`, width, height, descriptionurl: `https://commons.wikimedia.org/wiki/${index}`, extmetadata: { Artist: { value: "<a href='x'>Mark König</a>" }, LicenseShortName: { value: "CC BY-SA 4.0" } } }],
});

describe("the ship's own photo from Wikimedia Commons", () => {
  it("the ship alone, named in the file, over a pier shot with other ships", () => {
    const p = pickShipPhoto("Silver Spirit", [
      img(1, "File:Hamburg at Pier 24 and Silver Spirit at Pier 27 in Port of Tallinn 11 July 2018.jpg"),
      img(2, "File:Seaven Pride assisted by Captain Dimitris II near Agia Marina Beach.jpg"),
      img(3, "File:NO18 6-22 MS Silver Spirit (IMG 0061 2880x1920 oTmC 20-80).jpg", 2880, 1871),
    ]);
    expect(p).toEqual({ url: "https://upload.wikimedia.org/thumb/3.jpg", credit: "Mark König · CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/3" });
  });
  it("nothing when no file is named for the ship", () => {
    expect(pickShipPhoto("Silver Spirit", [img(1, "File:Seaven Pride near Rhodes.jpg")])).toBeNull();
  });
});

describe("a tour's photo from Commons (no key needed)", () => {
  it("a wide photo naming the place, never a map or a tall shot", () => {
    expect(pickCommonsPhoto("Speedboat Tour to the Pitons and Snorkeling | Soufriere, Saint Lucia", [
      img(1, "File:Map of Saint Lucia.png"),
      img(2, "File:Gros Piton portrait.jpg", 1000, 1500),
      img(3, "File:The Pitons from Soufriere, Saint Lucia.jpg"),
    ])?.url).toBe("https://upload.wikimedia.org/thumb/3.jpg");
    // Scenery over vehicles: never the bus or the coast guard cutter that share the town's name.
    expect(pickCommonsPhoto("Fort-de-France excursion | Fort-de-France, Martinique", [
      img(1, "File:Van Hool ExquiCity 24 n°5002 - Fort-de-France Almadies (Martinique).jpg"),
      img(2, "File:Fort-de-France street.jpg"),
      img(3, "File:Bay of Fort-de-France, Martinique.jpg"),
    ])?.url).toBe("https://upload.wikimedia.org/thumb/3.jpg");
    expect(pickCommonsPhoto("Barbados", [img(1, "File:US Coast Guard Cutter James makes port of call in Barbados.jpg")])).toBeNull();
    expect(keywords("Half-Day Beach Escape: Snorkel, Swim & Turtle Encounters")).toEqual(["beach", "escape", "snorkel", "swim", "turtle", "encounters"]);
  });
});

describe("a tour's photo is of its own town", () => {
  it("never a beach somewhere else that shares the tour's words", () => {
    expect(pickCommonsPhoto("Beach Escape Snorkel | Willemstad, Curaçao", [img(1, "File:Harbour Bay and Beach, Kinghorn - geograph.org.uk.jpg")])).toBeNull();
    expect(pickCommonsPhoto("Catamaran to Great Bird Island | St John's, Antigua and Barbuda", [img(1, "File:Church of St. John at Kaneo 6.jpg")])).toBeNull();
    expect(pickCommonsPhoto("Beach Escape Snorkel | Willemstad, Curaçao", [img(1, "File:Harbour Bay and Beach, Kinghorn.jpg"), img(2, "File:Willemstad waterfront, Curaçao.jpg")])?.url).toBe("https://upload.wikimedia.org/thumb/2.jpg");
  });
});
