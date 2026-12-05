import { describe, it, expect } from "vitest";
import { pickShipPhoto } from "./shipPhoto";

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
