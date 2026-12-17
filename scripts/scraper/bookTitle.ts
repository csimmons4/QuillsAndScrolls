/** A name as the books print it: small words lower case after the first ("Hunger of Hadar",
 *  "The Infernal Machine of Lum the Mad"); the wiki capitalizes some of them */
export function bookTitle(name: string): string {
  return name.replace(/(?<=\S\s)(Of|The|And|Or|In|On|To|With|From|For|A|An)(?=\s)/g, w => w.toLowerCase())
}
