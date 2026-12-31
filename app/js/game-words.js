// game-words.js: words that people use in a wish for a game, and what they mean for games.js.
// ROLES: someone who is a known shape in other clothes. PHRASES: several words that mean one thing. french(): the same for French.

const rows = (text) => text.trim().split('\n').map((l) => l.trim().split(/\s*\|\s*/));

/** words | thing | colour | wears (name:colour) | size | rides. The first word is the name that is shown. */
export const ROLES = {};
const roleOf = new Map();
for (const [words, thing, color, wears, size, ride] of rows(`
  cowboy cowgirl sheriff bandit outlaw | person | #8a5a34 | hat:#6b4426
  santa santa-claus | person | #c2281f | hat:#c2281f scarf:#f3f1ec
  elf | person | #3f8a3c | hat:#3f8a3c | 0.8
  witch witches | person | #4a2f6b | hat:#1b1918
  princess | person | #ec8fb0 | crown
  prince | person | #2a5fc0 | crown
  king emperor | person | #7341a8 | crown
  queen | person | #a01522 | crown
  vampire vampires | person | #1b1918 | bowtie:#c2281f
  police policeman policemen cop cops officer officers | person | #1c2f5c | hat:#1c2f5c
  robber robbers thief thieves burglar burglars crook spy | person | #26262c | scarf:#1b1918
  farmer farmers | person | #5f7d3c | hat:#d8b35a
  hunter hunters | person | #55613a | hat:#3f4a2a
  soldier soldiers army | person | #5b6340 | helmet:#4a5236
  viking vikings | person | #7d5a3a | helmet:#9a9ca0
  warrior warriors hero gladiator gladiators | person | #a8703a | helmet:#c9a24a
  athlete athletes player-person | person | #c2281f | | 1.05
  defender defenders | person | #2a5fc0
  firefighter firefighters fireman | person | #c98a1e | helmet:#c2281f
  chef cook baker | person | #f3f1ec | hat:#f3f1ec
  guard guards security | person | #2f3f5c | helmet:#5a6472
  tourist tourists | person | #35b5ac | hat:#d8b35a
  explorer archaeologist adventurer | person | #a08a5a | hat:#6b4426
  scientist doctor nurse | person | #f3f1ec | glasses
  grandma granny grandmother | person | #9a6aa0 | glasses | 0.9
  grandpa grandfather | person | #7d6a55 | glasses | 0.95
  girl | person | #c02f8a | | 0.8
  boy kid child toddler | person | #2a8fc0 | | 0.8
  children kids | person | #e8a01e | | 0.8
  skier snowboarder | person | #e0412e | scarf:#f0c02c
  skateboarder skater | person | #2a8fc0 | hat:#26262c | 1 | skateboard
  cyclist biker | person | #3f8a3c | helmet:#e8781e | 1 | bicycle
  mummy mummies | zombie | #e3d8b8
  troll trolls ogre ogres orc orcs | zombie | #55703f | | 1.35
  goblin goblins gnome gnomes gremlin | zombie | #6f9a3a | hat:#8a4a2e | 0.75
  monster monsters beast creature | slime | #8a4fc0 | | 1.2
  demon demons devil devils | zombie | #a01522 | | 1.1
  gorilla gorillas | monkey | #2f2a2a | | 1.35
  polar-bear | bear | #eef1f3 | | 1.2
  teddy-bear | bear | #b98a52 | scarf:#c2281f | 0.65
  grizzly | bear | #5a3a24 | | 1.2
  rat rats | mouse | #6b625a
  goose geese swan swans | duck | #f3f1ec | | 1.15
  donkey mule | horse | #8c8a87 | | 0.85
  goat goats | sheep | #d8cdb8 | | 0.95
  leopard cheetah jaguar | tiger | #d8a83e
  lizard gecko iguana | crocodile | #6fae3a | | 0.7
  crow crows raven ravens | bird | #1f1f26
  seagull seagulls gull gulls | bird | #eef1f3
  eagle eagles hawk hawks falcon | bird | #6f4a2e | | 1.4
  parrots parrot | bird | #2f9a4a
  flyinsect mosquito mosquitoes | bee | #3a3c42 | | 0.6
  squid kraken jellyfish | octopus | #b06ad0 | | 1.1
  salmon tuna sardine sardines | fish | #8aa3b5
  lobster lobsters | crab | #a01522
  worm worms | snake | #d98a8a | | 0.6
  police-car | car | #1c2f5c
  fire-truck fire-engine | truck | #c2281f
  tractor | truck | #3f8a3c
  ambulance | truck | #f3f1ec
  speedboat motorboat speed-boat | boat | #e8ecef
  gold money cash dollar dollars | coin
  gold-bar | cheese | #e8ad34
  crumb crumbs | bread | | | 0.6
  cookie cookies | donut | #a5683a
  cherry cherries | apple | #a01522 | | 0.6
  tomato tomatoes | apple | #d2302a
  peach peaches | apple | #f0a070
  coconut coconuts | sphere | #6b4528
  snowball | sphere | #f4f6f8
  newspaper newspapers letter letters mail | book | #e6e3de
  trashcan trashcans garbage trash rubbish bin | barrel | #6f7a72
  tombstone tombstones grave-stone | rock | #8c8a87
  blossom blossoms | tree | #f0a9c0
  bamboo | palm | #7fae3f
  shop store restaurant supermarket hospital hotel bank airport | building | #cdbfa8
`)) {
  const list = words.split(' '), made = { thing, ...(color ? { color } : {}), ...(wears ? { wears: wears.split(' ').map((w) => { const [n, c] = w.split(':'); return c ? { name: n, color: c } : n; }) } : {}), ...(size && +size !== 1 ? { size: +size } : {}), ...(ride ? { ride } : {}) };
  // The name that is shown is the word that was used, as one of them: "goblins" gives "goblin".
  for (const w of list) {
    const single = [w.replace(/ies$/, 'y'), w.replace(/ves$/, 'f'), w.replace(/men$/, 'man'), w.replace(/(ch)es$/, '$1'), w.replace(/s$/, ''), w === 'geese' ? 'goose' : w].find((o) => o !== w && list.includes(o));
    ROLES[single ?? w] = made; roleOf.set(w, { name: single ?? w, many: !!single || /^(children|kids|army|police|cash|money)$/.test(w) });
  }
}
/** {name, many, ...what it is made of} or null. */
export const role = (w) => { let r = roleOf.get(w); if (!r && /s$/.test(w)) { r = roleOf.get(w.slice(0, -1)); r &&= { ...r, many: true }; } return r ? { ...ROLES[r.name], as: r.name, many: r.many } : null; };

/** Several words that mean one: they are replaced before the sentence is read. */
const PHRASES = [
  [/\b(?:looking|look|looks|searching|search|searches|hunting|hunts|digging|digs|fishing) for\b/g, 'find'], [/\b(?:drop(?:s|ping)? off|bring(?:s|ing)?|carr(?:y|ies|ying) (?=\w+ (?:home|back|to))|hand(?:s|ing)? out)/g, 'deliver '], [/\bpick(?:s|ing)? up\b/g, 'collect'],
  [/\bfishing\b(?! rod)/g, 'catch fish'], [/\bstomp(?:s|ing)? on\b/g, 'stomp'], [/\b(?:abduct|kidnap|captur|swallow|hoard|harvest|clean)(?:s|es|ing|ting|ping)?\b/g, 'collect'],
  [/\b(?:run|runs|running|escape|escapes|escaping|flee|flees|fleeing|get|gets|getting) away from\b/g, 'run from'], [/\b(?:without )?(?:being |be |gets? |getting |is |are )?(?:eaten|caught|chased|hunted|guarded|attacked|killed|hit|stopped|bitten|followed) by\b/g, 'against'],
  [/\bdesert(?:ed)? island/g, 'island'], [/\b(?:new york|tokyo|paris|london|rome|berlin|manhattan|downtown)\b/g, 'city'], [/\bwild west\b|\bfar west\b|\baustralia\b|\bwestern\b/g, 'desert'], [/\bhaunted (?:house|mansion|castle|hotel)\b/g, 'haunted'],
  [/\b(police|toy|race|racing|sports|old|vintage|monster) (car|truck)s?\b/g, (m, a, b) => (a === 'police' ? `police-${b}${/s$/.test(m) ? 's' : ''}` : m.slice(a.length + 1))], [/\bfire (truck|engine)s?\b/g, 'fire-truck'], [/\bspeed ?boats?\b/g, 'speedboat'], [/\bpolar bear(s?)\b/g, 'polar-bear$1'], [/\bteddy(?: bear)?(s?)\b/g, 'teddy-bear$1'],
  [/\b(?:trash|garbage|rubbish) (?:can|bin)s?\b/g, 'trashcans'], [/\bcherry (?:blossoms?|trees?)\b/g, 'blossoms'], [/\bsunflower seeds?\b/g, 'seeds'], [/\boxygen (?:bottles|tanks)\b/g, 'bottles'], [/\blily ?pads?\b/g, 'pond'], [/\bflying saucers?\b/g, 'ufos'], [/\balien ships?\b/g, 'ufo'], [/\bspace ?(?:invaders|shooter)\b/g, 'space shooter'], [/\bvideo ?game\b/g, 'game'],
  [/\b(?:catch|catches|catching|eat|eats|eating|swallow|swallows|collect) fl(?:y|ies)\b/g, 'eat flyinsect'], [/\bsnowball fight\b/g, 'battle in the snow with snowballs'], [/\bpillow fight\b/g, 'battle'], [/\bkung ?fu\b/g, 'fighting'], [/\bgold bars?\b/g, 'gold-bar'],
  [/\bski(?:s|ing)?\b/g, 'skier runs in the snow'], [/\bsnowboard(?:s|ing)?\b/g, 'skier runs in the snow'], [/\bcross(?:es|ing) (?:a |the )?(?:\w+ )?(?:road|street|highway)s?\b/g, 'runs through the city and dodges'], [/\bsliding\b/g, 'running'], [/\b(?:swings?|swinging|parachut\w+)\b/g, 'platformer'],
  [/\bspooky\b|\bcreepy\b/g, 'haunted'], [/\b(?:by|under|in) (?:the )?(?:moon|stars|moonlight)\b/g, 'at night'], [/\bdeep sea\b|\bunder ?(?:the )?(?:sea|ocean|water)\b/g, 'underwater'], [/\b(?:above|in|over|through) the (?:clouds|sky)\b/g, 'in the clouds'], [/\bkid.?s? (?:bed)?room\b/g, 'bedroom'],
  [/\bgather nuts\b/g, 'collect nuts'], [/\bmermen\b/g, 'mermaids'], [/\bpirate (ship|boat)s?\b/g, 'boat'], [/\b(?:football|soccer|rugby|basketball|baseball|hockey|tennis) (?:player|star)(s?)\b/g, 'athlete$1'], [/\bbad guys?\b|\bbaddies\b/g, 'enemies'], [/\bsnow ?men\b/g, 'snowmans'], [/\bbut (?:the )?\w+ (?:shoots?|fights?) back\b/g, 'fights with a gun'],
];
export const phrases = (t) => PHRASES.reduce((s, [re, to]) => s.replace(re, to), t);

/* ---------- French: word by word into the English that games.js reads ---------- */

const FR = new Map(), AFTER = new Set(); // AFTER: a French adjective stands after its noun, an English one before
for (const [to, from, adjective] of rows(`
  a | un une
  the | le la les l au aux
  of | de du d
  some | des
  and | et puis
  with | avec
  without | sans
  in | dans en
  on | sur
  under | sous
  against | contre
  that | qui que qu
  to | pour vers à a
  is | est sont
  by | par
  her | son sa ses leur leurs mon ma mes ton ta tes notre
  he | il elle ils elles
  i | je j
  you | tu vous
  while | pendant tandis
  before | avant
  game | jeu jeux
  cat | chat chatte chaton
  cats | chats chattes chatons
  dog | chien chienne chiot
  dogs | chiens chiots
  mouse | souris
  rat | rat
  rats | rats
  rabbit | lapin
  rabbits | lapins
  fox | renard
  foxes | renards
  wolf | loup
  wolves | loups
  bear | ours ourson
  frog | grenouille crapaud
  frogs | grenouilles crapauds
  penguin | pingouin manchot
  penguins | pingouins manchots
  bird | oiseau
  birds | oiseaux
  chicken | poule poulet coq
  chickens | poules poulets
  duck | canard
  ducks | canards
  horse | cheval
  horses | chevaux
  cow | vache
  cows | vaches
  pig | cochon
  pigs | cochons
  sheep | mouton moutons
  elephant | éléphant
  elephants | éléphants
  lion | lion
  tiger | tigre
  tigers | tigres
  monkey | singe
  monkeys | singes
  snake | serpent
  snakes | serpents
  spider | araignée
  spiders | araignées
  bee | abeille
  bees | abeilles
  bat | chauve-souris
  owl | hibou chouette
  fish | poisson poissons
  shark | requin
  sharks | requins
  octopus | pieuvre poulpe
  turtle | tortue
  turtles | tortues
  crab | crabe
  crabs | crabes
  snail | escargot
  snails | escargots
  squirrel | écureuil
  hedgehog | hérisson
  deer | cerf biche
  dinosaur | dinosaure
  dinosaurs | dinosaures
  unicorn | licorne
  person | homme femme personne bonhomme
  people | gens hommes
  boy | garçon enfant
  girl | fille fillette
  children | enfants
  grandma | grand-mère mamie mémé
  grandpa | grand-père papi
  knight | chevalier
  knights | chevaliers
  princess | princesse
  king | roi
  queen | reine
  witch | sorcière
  wizard | sorcier magicien mage
  farmer | fermier
  robber | voleur cambrioleur bandit
  police | policier policiers flic flics
  soldier | soldat
  soldiers | soldats
  pirate | pirate
  pirates | pirates
  cowboy | cow-boy
  santa | père-noël
  ghost | fantôme
  ghosts | fantômes
  skeleton | squelette
  skeletons | squelettes
  monsters | monstres
  zombie | zombi
  zombies | zombies zombis
  aliens | extraterrestres martiens
  alien | extraterrestre martien
  astronaut | astronaute cosmonaute
  dragon | dragon
  mermaid | sirène
  snowman | bonhomme-de-neige
  spaceship | vaisseau fusée
  ufos | soucoupe-volante soucoupes-volantes soucoupes ovnis ovni
  plane | avion
  planes | avions
  helicopter | hélicoptère
  boat | bateau
  boats | bateaux
  car | voiture auto
  cars | voitures autos
  truck | camion
  motorcycle | moto
  bicycle | vélo bicyclette
  train | train
  tank | char
  cheese | fromage fromages
  coins | pièces argent
  gold | or
  gems | diamants bijoux joyaux
  gem | diamant bijou
  chests | trésors trésor coffres
  stars | étoiles
  star | étoile
  mushrooms | champignons
  mushroom | champignon
  flowers | fleurs
  flower | fleur
  carrots | carottes
  apples | pommes
  bananas | bananes
  strawberries | fraises
  cakes | gâteaux
  cake | gâteau
  eggs | oeufs œufs
  egg | oeuf œuf
  honey | miel
  bread | pain
  hearts | coeurs cœurs
  gifts | cadeaux
  key | clé clef
  keys | clés clefs
  balloons | ballons
  crown | couronne
  hat | chapeau
  sword | épée sabre
  gun | pistolet fusil laser
  house | maison
  castle | château
  tower | tour
  towers | tours
  tree | arbre
  trees | arbres
  rocks | rochers pierres
  forest | forêt bois
  jungle | jungle
  city | ville rue rues
  harbor | port
  sea | mer océan lac
  beach | plage île
  desert | désert
  snow | neige glace
  mountain | montagne montagnes
  farm | ferme
  cave | grotte caverne
  kitchen | cuisine
  bedroom | chambre
  garden | jardin parc
  cemetery | cimetière
  volcano | volcan
  space | espace
  moon | lune
  night | nuit
  sunset | crépuscule
  day | jour
  fights | combat bat affronte tue combattre combats bataille
  shoots | tire tirer
  steals | voler dérobe vole-le
  collects | ramasse ramasser récolte collecte collectionne attrape attraper livre
  finds | cherche chercher trouve trouver recherche
  eats | mange manger
  rescues | sauve sauver délivre
  runs | court courir fuit fuir
  avoids | évite éviter esquive
  jumps | saute sauter
  climbs | grimpe grimper escalade
  flies | survole
  defend | défend défendre protège protéger défends
  attack | attaquent attaque envahissent
  race | course courses
  maze | labyrinthe
  platform | plateforme plateformes
  boss | boss chef
  waves | vagues vague
  laps | circuits
  lives | vies vie
  levels | niveaux niveau
  minutes | minutes
  guarded | gardé gardée gardés
  add | ajoute ajouter ajoutez mets
  remove | enlève enlever supprime retire
  replace | remplace remplacer
  make | fais rends transforme
  more | plus
  fewer | moins
  faster | vite rapidement
  easier | facilement
  enemies | ennemis ennemi
  last | dernier dernière
  one | une-seule
  two | deux
  three | trois
  four | quatre
  five | cinq
  six | six
  seven | sept
  eight | huit
  nine | neuf
  ten | dix
  red | rouge rouges | adjective
  blue | bleu bleue bleus | adjective
  green | vert verte verts | adjective
  yellow | jaune jaunes | adjective
  black | noir noire noirs | adjective
  white | blanc blanche blancs | adjective
  purple | violet violette | adjective
  pink | rose | adjective
  orange | orange | adjective
  gray | gris grise | adjective
  brown | marron brun brune | adjective
  golden | doré dorée dorés | adjective
  small | petit petite petits petites
  big | grand grande gros grosse grands
  giant | géant géante géants géantes | adjective
  ninja | ninja
  haunted | hanté hantée | adjective
  easy | facile
  hard | difficile dur
  fast | rapide | adjective
  slow | lent lente | adjective
`)) for (const w of from.split(' ')) { FR.set(w, to); if (adjective) AFTER.add(w); }
const FR_PHRASES = [
  [/\bcoucher du soleil\b/g, 'crépuscule'], [/\bchauves?-souris\b/g, 'chauve-souris'], [/\bvaisseaux? spatial\b/g, 'vaisseau'], [/\bsoucoupes? volantes?\b/g, 'soucoupes-volantes'], [/\bbonhomme de neige\b/g, 'bonhomme-de-neige'], [/\bpère no[eë]l\b/g, 'père-noël'], [/\bgrand[- ]mère\b/g, 'grand-mère'],
  [/(?<!\p{L})à la fin\b/gu, 'boss'], [/\bla nuit\b|\bde nuit\b/g, 'at night'], [/\bsous la mer\b|\bsous l.eau\b/g, 'underwater'], [/\bsaut\S* de plateformes? en plateformes?\b/g, 'plateforme'], [/\bjeu de plateformes?\b/g, 'plateforme'], [/\b(\d+|trois|quatre|cinq|six|sept|huit) tours\b/g, '$1 circuits'], [/\bplus vite\b/g, 'faster'], [/\bplus facile\b/g, 'easier'], [/\bplus (?:difficile|dur)\b/g, 'harder'], [/\bplus d.ennemis\b/g, 'more enemies'], [/\bs.enfuit\b/g, 'fuit'], [/\bvole(?= (?:des|du|un|une|les|le|la|l)\b)/g, 'dérobe'], [/\bvolent?\b(?!-)/g, 'survole'],
];
const ONLY = new Set('un une le les des du dans avec qui et contre sur sous est une dans pour par aux au ses'.split(' '));
const cut = (t) => t.match(/\d+|[\p{L}]+(?:-[\p{L}]+)*|[,.;:!]/gu) ?? [];
/** The sentence in English when it is French, else null. */
export function french(text) {
  let t = text.toLowerCase().replace(/[\u2019`]/g, "'");
  const all = cut(t), sure = all.filter((w) => ONLY.has(w)).length, known = all.filter((w) => FR.has(w) && FR.get(w) !== w).length;
  if (!(sure >= 1 && known >= 2 && known >= all.filter((w) => /\p{L}/u.test(w)).length * 0.45) && !(known >= 2 && known >= all.length * 0.7)) return null;
  t = FR_PHRASES.reduce((s, [re, to]) => s.replace(re, to), t.normalize('NFC'));
  const out = [];
  for (const w of cut(t)) {
    const to = FR.get(w) ?? w, last = out.length - 1;
    if (AFTER.has(w) && last >= 0 && !/^(a|the|some|of|and|,)$/.test(out[last])) out.splice(last, 0, to); else out.push(to);
  }
  // "un dragon at the end": the boss stands before its word.
  return out.join(' ').replace(/ ([,.;:!])/g, '$1').replace(/\bsome\b/g, '').replace(/\bto the trees\b/g, 'in the trees').replace(/\s+/g, ' ').trim();
}
