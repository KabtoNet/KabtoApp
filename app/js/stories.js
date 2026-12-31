// stories.js: small stories to try the training with. They are put together here, by simple rules: nobody else's text.
const NAMES = ['Mia', 'Tom', 'Lena', 'Omar', 'Ana', 'Kim', 'Noor', 'Leo', 'Yuki', 'Sam'];
const PLACES = [['the garden', 'under a tree'], ['the river', 'behind a stone'], ['the market', 'near the old clock'], ['the hill', 'in the tall grass'], ['the beach', 'in the warm sand'], ['the forest', 'beside a small path']];
const FINDS = [['a small key', 'It was made of gold.', 'opened a wooden box'], ['a red kite', 'It had a long tail.', 'flew it above the roofs'], ['an old map', 'It was full of tiny drawings.', 'followed it to a hidden bridge'], ['a round lamp', 'It gave a soft light.', 'put it next to the window'], ['a black cat', 'It was very hungry.', 'gave it some milk'], ['a blue bird', 'It had a hurt wing.', 'made a warm nest for it'], ['a heavy helmet', 'It was as old as the hill.', 'cleaned it until it was bright'], ['a little boat', 'It had a white sail.', 'let it go on the water']];
const TIMES = ['One morning', 'One evening', 'After school', 'On a rainy day', 'In the summer', 'Before dinner'];
const FEEL = [['happy', 'smiled'], ['proud', 'laughed'], ['calm', 'sat down for a while'], ['surprised', 'jumped up']];
const ENDS = ['That night, NAME told the story to everyone.', 'From that day, NAME went back every week.', 'NAME kept the secret for a long time.', 'NAME and FRIEND are still good friends.'];

/** The same stories every time: about 110,000 characters. */
export function STORIES(count = 420) {
  let seed = 11;
  const one = (list) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return list[(seed >> 8) % list.length]; };
  const out = [];
  for (let i = 0; i < count; i++) {
    const name = one(NAMES), friend = one(NAMES.filter((n) => n !== name)), [place, spot] = one(PLACES), [thing, about, did] = one(FINDS), [feel, act] = one(FEEL);
    out.push(`${one(TIMES)}, ${name} went to ${place}. There was ${thing} ${spot}. ${about} ${one([`"Look at this!" said ${name}.`, `"What is it?" asked ${friend}.`, `${name} called ${friend}.`])} ${one([`Together they ${did}.`, `${name} ${did}.`, `${friend} helped, and they ${did}.`])} ${name} was ${feel} and ${act}. ${one(ENDS).replaceAll('NAME', name).replaceAll('FRIEND', friend)}\n`);
  }
  return out.join('\n');
}
