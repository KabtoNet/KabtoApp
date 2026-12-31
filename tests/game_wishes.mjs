// Ninety-five wishes, as people type them, and what each one asks for. How much of it does the game show?
// Written before the reader was improved (it showed 155 of 240 then, and 5 of 45 in French), so that the count is a fair one.
// "sea" also means under the sea. node tests/game_wishes.mjs lists what is missing.
// Each wish: the sentence, then what was asked for. A list with "|" inside a word means that any of them will do.
//   k kind   h hero   f foes   p prizes   b boss   s place   t time   w weapon   r what the hero rides   g goal
//   c colour of the hero (a name)   on what the hero wears   d what stands around   n rounds   x other choices of the game
import { pathToFileURL } from 'node:url';
import { COLORS } from '../app/js/scene3d.js';
import { finish, read } from '../app/js/games.js';

export const WISHES = [
  ['a cat that steals fish in a harbor at night', { k: 'quest', h: 'cat', p: 'fish', s: 'harbor', t: 'night' }],
  ['a dog chasing squirrels in the park', { k: 'quest|fight', h: 'dog', f: 'squirrel', s: 'forest|day' }],
  ['dinosaur runs from a volcano', { k: 'run', h: 'dinosaur', s: 'lava' }],
  ['a little girl looking for her lost teddy bear in a dark forest', { k: 'quest', h: 'person', p: 'bear', s: 'forest', t: 'night' }],
  ['pirates looking for treasure on a desert island', { k: 'quest', h: 'pirate', p: 'chest|gem|coin', s: 'beach' }],
  ['a witch flying on her broom collecting pumpkins on halloween', { k: 'fly|quest', h: 'witch', p: 'pumpkin', s: 'grave' }],
  ['a chicken crossing a busy road with cars and trucks', { k: 'run|cross', h: 'chicken', f: 'car truck', s: 'city' }],
  ['race with old cars through the desert at sunset', { k: 'race', h: 'car', s: 'desert', t: 'sunset' }],
  ['shark eats small fish in the ocean', { k: 'quest', h: 'shark', p: 'fish', s: 'sea' }],
  ['a knight rescues a princess from a dragon in a castle', { k: 'quest|fight', h: 'knight', p: 'princess', b: 'dragon', s: 'castle' }],
  ['bees collecting honey from flowers', { k: 'quest|fly', h: 'bee', p: 'honey', d: 'flower' }],
  ['a hedgehog that rolls through a green valley and grabs rings', { k: 'run|quest', h: 'hedgehog', p: 'ring' }],
  ['a tank battle in a ruined city', { k: 'fight', h: 'tank', f: 'tank', s: 'city' }],
  ['a delivery guy on a bike dropping off pizzas in the city', { k: 'quest|race|run', h: 'person', r: 'bicycle', p: 'pizza', s: 'city' }],
  ['save the penguins from the polar bears', { k: 'quest', p: 'penguin', f: 'bear', s: 'snow' }],
  ['astronaut lost in space looking for oxygen bottles', { k: 'quest', h: 'astronaut', p: 'bottle', s: 'space' }],
  ['a duck hunting game but the duck shoots back at the hunters', { k: 'fight', h: 'duck', f: 'person', w: 'shot' }],
  ['mermaid searching for pearls underwater while avoiding sharks', { k: 'quest', h: 'mermaid', p: 'pearl', f: 'shark', s: 'sea' }],
  ['robot cleaning a messy kitchen', { k: 'quest', h: 'robot', s: 'kitchen' }],
  ['a hamster in a maze looking for sunflower seeds', { k: 'quest', h: 'hamster|mouse', p: 'seed|flower', x: { maze: true } }],
  ['ski downhill and avoid the trees', { k: 'run', f: 'pine|tree', s: 'snow' }],
  ['two samurai duel under cherry blossoms', { k: 'fight', h: 'samurai', f: 'samurai', w: 'sword' }],
  ['a vampire hunting bats in a castle at midnight', { k: 'fight', h: 'vampire', f: 'bat', s: 'castle', t: 'night' }],
  ['Santa delivers presents on the rooftops on a snowy night', { k: 'jump|quest', h: 'santa', p: 'gift', s: 'snow', t: 'night' }],
  ['frog jumping on lily pads to catch flies', { k: 'jump', h: 'frog', p: 'fly|bee', s: 'sea|forest' }],
  ['kangaroo jumping over cactuses in australia', { k: 'jump|run', h: 'kangaroo', f: 'cactus', s: 'desert' }],
  ['a gorilla throws barrels and I have to climb up', { k: 'jump', f: 'monkey|barrel|gorilla' }],
  ['a small red plane shooting balloons above the clouds', { k: 'fly', h: 'plane', c: 'red', f: 'balloon' }],
  ['submarine exploring the deep sea with octopuses', { k: 'quest|fly', h: 'submarine', f: 'octopus', s: 'sea' }],
  ['tower defense where chickens protect their eggs from foxes', { k: 'defend', h: 'chicken', g: 'egg', f: 'fox' }],
  ['an ant carrying crumbs home through the garden while spiders attack', { k: 'quest', h: 'ant', p: 'bread|crumb', f: 'spider', s: 'forest|garden' }],
  ['cowboy vs aliens in the wild west', { k: 'fight', h: 'cowboy', f: 'alien', s: 'desert' }],
  ['ghost hunter in a haunted house', { k: 'fight|quest', h: 'person', f: 'ghost', s: 'grave|house' }],
  ['a monkey swinging through the jungle collecting bananas', { k: 'jump|quest', h: 'monkey', p: 'banana', s: 'forest|jungle' }],
  ['police car chasing robbers through new york', { k: 'race|run|quest', h: 'car', f: 'car|person', s: 'city' }],
  ['a snail race', { k: 'race', h: 'snail', x: { karts: false } }],
  ['elephants vs mice, 10 waves', { k: 'fight', h: 'elephant', f: 'mouse', n: 10 }],
  ['a wizard with a purple hat fights slimes in a cave', { k: 'fight', h: 'wizard', on: 'hat', f: 'slime', s: 'castle|cave' }],
  ['helicopter rescue in the mountains', { k: 'fly|quest', h: 'helicopter', d: 'mountain' }],
  ['a fat cat stealing sushi from a restaurant', { k: 'quest', h: 'cat', p: 'sushi', s: 'city|kitchen' }],
  ['Snowball fight between snowmen', { k: 'fight', h: 'snowman', f: 'snowman', s: 'snow' }],
  ['a giant octopus attacks ships and I must defend the port with cannons', { k: 'defend', f: 'octopus', s: 'harbor|sea' }],
  ['ninja running on rooftops at night, jumping over gaps', { k: 'jump', h: 'ninja', s: 'city', t: 'night' }],
  ['a grandma fighting zombies with her handbag', { k: 'fight', h: 'person|grandma', f: 'zombie' }],
  ['dragon rider burning castles', { k: 'fly|fight', r: 'dragon', d: 'castle' }],
  ['a rabbit that has to eat all the carrots before the farmer catches it', { k: 'quest', h: 'rabbit', p: 'carrot', f: 'person|farmer', s: 'farm' }],
  ['speed boat race around an island', { k: 'race', h: 'boat', s: 'beach|sea' }],
  ['wolves in the snow, I am a deer trying to survive', { k: 'fight|quest|run', h: 'deer', f: 'wolf', s: 'snow' }],
  ['a toy car driving through a kid\'s bedroom', { k: 'race|run', h: 'car', s: 'house|room' }],
  ['collect stars with a unicorn over a rainbow', { k: 'quest|fly|jump', h: 'unicorn', p: 'star' }],
  ['burger that runs away from hungry people', { k: 'run', h: 'burger', f: 'person' }],
  ['a turtle trying to get to the sea without being eaten by crabs and birds', { k: 'quest|run', h: 'turtle', f: 'crab bird', s: 'beach|sea' }],
  ['an old man fishing on a lake', { k: 'quest', h: 'person', p: 'fish', s: 'sea' }],
  ['bank robber escaping from police in an airport', { k: 'quest|run', h: 'person|robber', f: 'police|person', s: 'city|airport' }],
  ['space invaders but with cows', { k: 'fly', f: 'cow', s: 'space' }],
  ['a brave mouse with a sword fights rats in the sewers', { k: 'fight', h: 'mouse', w: 'sword', f: 'rat|mouse', s: 'castle|sewer' }],
  ['a panda learning kung fu against tigers in a bamboo forest', { k: 'fight', h: 'panda', f: 'tiger', s: 'forest' }],
  ['skateboarder in the city collecting coins and dodging trash cans', { k: 'run', h: 'person', r: 'skateboard', p: 'coin', f: 'barrel|trash', s: 'city' }],
  ['a giraffe and a zebra racing in the savanna', { k: 'race', h: 'giraffe', f: 'zebra', s: 'desert|savanna' }],
  ['an owl hunting mice in the forest by moonlight', { k: 'quest|fight|fly', h: 'owl', p: 'mouse|*', s: 'forest', t: 'night' }],
];
export const FRENCH = [
  ['un chat qui vole des poissons dans un port la nuit', { k: 'quest', h: 'cat', p: 'fish', s: 'harbor', t: 'night' }],
  ['une course de voitures dans le désert au coucher du soleil', { k: 'race', h: 'car', s: 'desert', t: 'sunset' }],
  ['un chevalier combat des squelettes dans un château avec un dragon à la fin', { k: 'fight', h: 'knight', f: 'skeleton', b: 'dragon', s: 'castle' }],
  ['une grenouille qui saute de plateforme en plateforme dans la forêt', { k: 'jump', h: 'frog', s: 'forest' }],
  ['un pingouin court dans la neige et évite les ours', { k: 'run', h: 'penguin', f: 'bear', s: 'snow' }],
  ['une souris cherche du fromage dans un labyrinthe gardé par des chats', { k: 'quest', h: 'mouse', p: 'cheese', f: 'cat', x: { maze: true } }],
  ['un vaisseau spatial contre des soucoupes volantes', { k: 'fly', h: 'spaceship', f: 'ufo', s: 'space' }],
  ['défendre la maison contre des loups et des araignées, 8 vagues', { k: 'defend', g: 'house', f: 'wolf spider', n: 8 }],
  ['un renard rouge ramasse des champignons, facile', { k: 'quest', h: 'fox', c: 'red', p: 'mushroom', x: { hard: 0.65 } }],
  ['un astronaute sur la lune tire sur des extraterrestres', { k: 'fight', h: 'astronaut', w: 'shot', f: 'alien', s: 'moon' }],
];

/** Twenty-five more, first tried when the reader was done: it showed 77 of 82 and 18 of 19 of what they ask. */
export const LATER = [
  ['a hungry crocodile hunting ducks in a swamp', { k: 'fight|quest', h: 'crocodile', f: 'duck', s: 'swamp|forest|sea' }],
  ['a squirrel gathering nuts before winter comes', { k: 'quest', h: 'squirrel', p: 'nut', s: 'snow' }],
  ['a boy on a bicycle delivering newspapers in a village', { k: 'quest|run|race', h: 'person', r: 'bicycle', p: 'newspaper|book', s: 'city' }],
  ['fire truck racing to a burning house', { k: 'race', h: 'truck', d: 'house' }],
  ['a mummy guards the pyramid and I steal the gold', { k: 'quest', f: 'mummy', p: 'coin|gold', s: 'desert' }],
  ['an elephant stomping on cars in tokyo', { k: 'fight|jump|quest', h: 'elephant', f: 'car', s: 'city' }],
  ['a tiny spider climbing up a wall while avoiding birds', { k: 'jump', h: 'spider', f: 'bird' }],
  ['football player dodging defenders', { k: 'run', h: 'person', f: 'person' }],
  ['a viking fighting trolls in the snow with an axe', { k: 'fight', h: 'viking', f: 'troll', w: 'sword', s: 'snow' }],
  ['a horse jumping over fences on a farm', { k: 'jump|run', h: 'horse', s: 'farm' }],
  ['a green frog eating flies in a pond', { k: 'quest', h: 'frog', c: 'green', p: 'fly|bee', s: 'sea|forest' }],
  ['monkeys invade the city, stop them with a banana gun', { k: 'fight|defend', f: 'monkey', w: 'shot', s: 'city' }],
  ['drive a bus through the city and pick up people', { k: 'quest|race|run', h: 'bus', p: 'person', s: 'city' }],
  ['a goose stealing bread from tourists at the beach', { k: 'quest', h: 'goose', p: 'bread', f: 'person', s: 'beach' }],
  ['alien ship abducting cows at night on a farm', { k: 'fly|quest', h: 'ufo', p: 'cow', s: 'farm', t: 'night' }],
  ['a black cat with a witch hat jumping between rooftops under the moon', { k: 'jump', h: 'cat', c: 'black', on: 'hat', s: 'city', t: 'night' }],
  ['penguin sliding on ice and dodging seals', { k: 'run', h: 'penguin', f: 'seal', s: 'snow' }],
  ['wizard school duel with 3 lives', { k: 'fight', h: 'wizard', f: 'wizard', n: 5 }],
  ['a small robot lost in a big factory looking for batteries', { k: 'quest', h: 'robot', p: 'battery', s: 'factory|city' }],
  ['king defends his castle from skeletons, very hard', { k: 'defend', g: 'castle', f: 'skeleton', x: { hard: 1.7 } }],
];
export const LATER_FRENCH = [
  ['un petit robot ramasse des étoiles dans l\'espace', { k: 'quest', h: 'robot', p: 'star', s: 'space' }],
  ['des zombies attaquent ma maison', { k: 'defend', g: 'house', f: 'zombie' }],
  ['un singe grimpe aux arbres pour attraper des bananes', { k: 'jump', h: 'monkey', p: 'banana', d: 'tree', s: 'forest' }],
  ['un requin mange des poissons sous la mer', { k: 'quest', h: 'shark', p: 'fish', s: 'sea' }],
  ['course de karts sur la plage avec 5 tours', { k: 'race', s: 'beach', n: 5 }],
];

/** What one wish asks for, and whether the game has it: [name, shown][]. */
export function marks(text, want) {
  const g = finish(read(text).raw), out = [], one = (a, b) => a.split('|').includes(b), any = (list, name) => list.some((o) => one(name, o?.name ?? o?.thing ?? o) || (o?.as && one(name, o.as)));
  const list = { f: g.foes, p: g.prizes, d: [...g.props, g.goal, ...g.foes], on: g.hero.wears ?? [] };
  for (const [key, v] of Object.entries(want)) {
    const add = (name, ok) => out.push([`${key}:${name}`, !!ok]);
    if (key === 'k') add(v, one(v, g.kind)); else if (key === 'h') add(v, one(v, g.hero.thing) || (g.hero.as && one(v, g.hero.as))); else if (key === 'b') add(v, one(v, g.boss?.thing)); else if (key === 's') add(v, one(v, g.set) || (g.set === 'under' && one(v, 'sea'))); else if (key === 't') add(v, one(v, g.time || 'day'));
    else if (key === 'w') add(v, one(v, g.hero.weapon)); else if (key === 'r') add(v, one(v, g.hero.ride)); else if (key === 'g') add(v, one(v, g.goal.thing)); else if (key === 'c') add(v, g.hero.color === COLORS[v]); else if (key === 'n') add(v, g.rounds === v);
    else if (key === 'x') for (const [name, is] of Object.entries(v)) add(`${name}=${is}`, g[name] === is);
    else for (const name of v.split(' ')) add(name, any(name.endsWith('|*') ? [...g.foes, ...g.prizes] : list[key], name));
  }
  return { out, game: g };
}
export function count(list) { let asked = 0, shown = 0, whole = 0; const missing = []; for (const [text, want] of list) { const { out, game } = marks(text, want), no = out.filter(([, ok]) => !ok).map(([n]) => n); asked += out.length; shown += out.length - no.length; if (!no.length) whole++; else missing.push([text, no, game.title, `${game.kind} ${game.set} ${game.time || 'day'} foes=${game.foes.map((f) => f.thing)} prizes=${game.prizes.map((f) => f.thing)}`]); } return { asked, shown, whole, of: list.length, missing }; }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const [name, list] of [['English', WISHES], ['French', FRENCH], ['Later, English', LATER], ['Later, French', LATER_FRENCH]]) {
  const c = count(list); for (const [t, no, title, more] of c.missing) console.log(`${t}\n    not shown: ${no.join(', ')}   (${title}: ${more})`);
  console.log(`${name}: ${c.shown} of ${c.asked} things shown, ${c.whole} of ${c.of} wishes complete\n`);
}
