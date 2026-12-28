'use strict';

/*
 * Character-name recognition for Isaiah 3D.
 * Entries deliberately provide broad printable archetypes only. They do not
 * recreate licensed costumes, exact colors, logos, signature markings, or
 * other distinctive character designs. Multiword aliases become one token.
 */
const CHARACTERS = [
  // Video games
  ['mario','upright',{head:1.18,arm:1.12,leg:0.92}], ['luigi','upright',{head:1.12,hgt:1.08,leg:1.05}],
  ['wario','upright',{bulk:1.35,head:1.18}], ['waluigi','upright',{hgt:1.18,leg:1.12}],
  ['princesspeach|peach','upright',{head:1.15}], ['princessdaisy|daisy','upright',{head:1.15}],
  ['rosalina','upright',{hgt:1.12}], ['toad','upright',{head:1.45,leg:0.72}],
  ['yoshi','quad',{snout:1.2,tail:'long',leg:1.15,bulk:1.12}], ['bowser','quad',{bulk:1.35,tail:'long',horns:'small',shell:1}],
  ['bowserjr','quad',{bulk:1.12,tail:'long',shell:1}], ['donkeykong|kingkong','upright',{bulk:1.4,arm:1.55,leg:0.82,head:1.12}],
  ['diddykong|dixiekong','upright',{arm:1.25,leg:0.9,tail:'long'}], ['kingkrool','upright',{bulk:1.4,tail:'long'}],
  ['kirby','upright',{bulk:1.55,head:1.45,arm:0.65,leg:0.55}], ['metaknight','upright',{bulk:0.9}],
  ['kingdedede','upright',{bulk:1.5,head:1.2}], ['pikachu','quad',{ears:'pointy',tail:'long',leg:0.9,snout:0.65}],
  ['eevee','quad',{ears:'pointy',tail:'fluffy',mane:1}], ['charizard','quad',{wings:2,tail:'long',snout:1.2,horns:'small'}],
  ['squirtle','quad',{shell:1,tail:'short',snout:0.7}], ['bulbasaur','quad',{snout:0.8,tail:'short',bulk:1.1}],
  ['jigglypuff','upright',{bulk:1.5,head:1.5,leg:0.5}], ['gengar','upright',{bulk:1.3,head:1.25}],
  ['mewtwo','upright',{hgt:1.18,tail:'long'}], ['lucario','upright',{ears:'pointy',snout:0.8,tail:'short'}],
  ['snorlax','upright',{bulk:1.65,head:1.2,leg:0.75}], ['sonic','upright',{ears:'pointy',spikes:8,leg:1.15}],
  ['tails|milestailsprower','upright',{ears:'pointy',tails:2,tail:'long'}], ['knuckles','upright',{bulk:1.15,arm:1.25}],
  ['shadowhedgehog','upright',{spikes:8,leg:1.15}], ['amyrose','upright',{ears:'pointy'}],
  ['dreggman|eggman','upright',{bulk:1.4}], ['crashbandicoot|cocobandicoot','upright',{ears:'pointy',tail:'long'}],
  ['spyro','quad',{wings:2,horns:'small',tail:'long',snout:1.2}], ['rayman','upright',{arm:1.1,leg:1.1}],
  ['pacman|mspacman','upright',{bulk:1.5,head:1.5,arm:0.6,leg:0.6}], ['megaman','upright',{bulk:1.05}],
  ['samusaran|samus','upright',{bulk:1.15}], ['link|heroofhyrule','upright',{ears:'pointy',leg:1.05}],
  ['princesszelda|zelda','upright',{ears:'pointy'}], ['ganondorf','upright',{bulk:1.3,hgt:1.1}],
  ['sheik','upright',{ears:'pointy'}], ['midna','upright',{ears:'pointy'}], ['skullkid','upright',{head:1.25}],
  ['foxmccloud','upright',{ears:'pointy',snout:0.8}], ['falcolombardi','bird',{tail:'fan'}],
  ['captainfalcon','upright',{hgt:1.12,leg:1.1}], ['steveminecraft|minecraftsteve','upright',{bulk:1.15,head:1.2}],
  ['alexminecraft|minecraftalex','upright',{bulk:1.1,head:1.2}], ['creeper','upright',{bulk:1.1,leg:0.65}],
  ['enderman','upright',{hgt:1.55,arm:1.3,leg:1.35}], ['irongolem','upright',{bulk:1.6,arm:1.45,leg:0.9}],
  ['villager','upright',{head:1.35}], ['warden','upright',{bulk:1.4,hgt:1.15}], ['ghast','ghost',{bulk:1.35}],
  ['sans','upright',{head:1.2,bulk:0.8}], ['papyrus','upright',{hgt:1.2}], ['frisk|chara','upright',{head:1.15}],
  ['cuphead|mugman','upright',{head:1.35}], ['hollowknight','upright',{head:1.3,horns:'small'}],
  ['hornet','upright',{head:1.15}], ['ori','upright',{ears:'long',leg:0.9}],
  ['madelineceleste|madeline','upright',{head:1.15}], ['fallguy|fallguysbean','upright',{bulk:1.35,leg:0.55,arm:0.65}],
  ['amonguscrewmate|crewmate|impostor','upright',{bulk:1.25,leg:0.55}],
  // Books
  ['harrypotter','upright',{head:1.12}], ['hermionegranger','upright',{head:1.12}], ['ronweasley','upright',{head:1.12}],
  ['albusdumbledore|dumbledore','upright',{beard:1,hgt:1.12}], ['rubeushagrid|hagrid','upright',{bulk:1.5,hgt:1.35,beard:1}],
  ['severussnape|snape','upright',{hgt:1.08}], ['voldemort','upright',{hgt:1.08}], ['dracomalfoy','upright',{hgt:1.05}],
  ['lunalovegood','upright',{head:1.12}], ['nevillelongbottom','upright',{bulk:1.08}],
  ['percyjackson','upright',{hgt:1.05}], ['annabethchase','upright',{hgt:1.05}],
  ['groverunderwood','upright',{ears:'pointy',horns:'small',leg:0.9}], ['nicodiangelo','upright',{hgt:1.05}],
  ['thaliagrace','upright',{hgt:1.05}], ['frodobaggins','upright',{leg:0.8,feet:1.2}],
  ['samwisegamgee','upright',{bulk:1.12,leg:0.8}], ['gandalf','upright',{beard:1,hgt:1.15}],
  ['aragorn','upright',{hgt:1.12}], ['legolas','upright',{ears:'pointy',hgt:1.1}],
  ['gimli','upright',{bulk:1.25,beard:1,leg:0.7}], ['gollum','upright',{bulk:0.7,arm:1.15,leg:0.85}],
  ['bilbobaggins','upright',{leg:0.8,feet:1.2}], ['alicewonderland|alice','upright',{head:1.1}],
  ['madhatter','upright',{head:1.15}], ['whiterabbit','quad',{ears:'long',tail:'pom'}],
  ['cheshirecat','quad',{ears:'pointy',tail:'long'}], ['peterpan','upright',{leg:1.05}],
  ['tinkerbell','upright',{wings:2,bulk:0.75}], ['captainhook','upright',{hgt:1.08}],
  ['wendydarling','upright',{hgt:1.02}], ['winniethepooh|poohbear','upright',{bulk:1.3,head:1.15}],
  ['piglet','quad',{snout:0.6,ears:'pointy'}], ['tigger','quad',{tail:'long',leg:1.2}],
  ['eeyore','quad',{ears:'long',tail:'long'}], ['paddingtonbear|paddington','upright',{bulk:1.15,snout:0.8}],
  ['sherlockholmes','upright',{hgt:1.08}], ['drwatson|johnwatson','upright',{bulk:1.05}],
  ['robinhood','upright',{hgt:1.08}], ['littlejohn','upright',{bulk:1.2,hgt:1.15}],
  ['pinocchio','upright',{nose:2}], ['geppetto','upright',{beard:1}], ['pippilongstocking|pippi','upright',{hgt:0.95}],
  ['matildawormwood|matilda','upright',{head:1.1}], ['willywonka','upright',{hgt:1.08}],
  ['charliebucket','upright',{hgt:1.0}], ['oompaloompa','upright',{hgt:0.82,head:1.15}],
  ['dorothygale|dorothy','upright',{hgt:1.0}], ['scarecrow','upright',{bulk:0.8,arm:1.15}],
  ['tinwoodman|tinman','upright',{bulk:1.0}], ['cowardlylion','upright',{mane:1,bulk:1.2}],
  ['aslan','quad',{mane:1,bulk:1.2}], ['lucypevensie|lucy','upright',{hgt:0.98}],
  ['edmundpevensie|edmund','upright',{hgt:1.0}], ['peterpevensie','upright',{hgt:1.08}],
  ['susanpevensie|susan','upright',{hgt:1.05}], ['katnisseverdeen|katniss','upright',{hgt:1.05}],
  ['peetamellark|peeta','upright',{hgt:1.08}], ['beowulf','upright',{bulk:1.3,hgt:1.15}],
  ['kingarthur','upright',{hgt:1.1}], ['merlin','upright',{beard:1,hgt:1.08}],
  ['mowgli','upright',{bulk:0.9}], ['baloo','upright',{bulk:1.4}], ['bagheera','quad',{bulk:0.9,tail:'long'}]
];

const phraseAliases = [["Donkey Kong","donkeykong"],["King Kong","donkeykong"],["Diddy Kong","diddykong"],["Dixie Kong","dixiekong"],["King K Rool","kingkrool"],["King K. Rool","kingkrool"],["Princess Peach","princesspeach"],["Princess Daisy","princessdaisy"],["Bowser Jr","bowserjr"],["Bowser Junior","bowserjr"],["Meta Knight","metaknight"],["King Dedede","kingdedede"],["Dr Eggman","dreggman"],["Doctor Eggman","dreggman"],["Crash Bandicoot","crashbandicoot"],["Coco Bandicoot","cocobandicoot"],["Ms Pacman","mspacman"],["Mega Man","megaman"],["Samus Aran","samusaran"],["Hero of Hyrule","link"],["Princess Zelda","princesszelda"],["Skull Kid","skullkid"],["Fox McCloud","foxmccloud"],["Falco Lombardi","falcolombardi"],["Captain Falcon","captainfalcon"],["Steve Minecraft","steveminecraft"],["Minecraft Steve","minecraftsteve"],["Alex Minecraft","alexminecraft"],["Minecraft Alex","minecraftalex"],["Iron Golem","irongolem"],["Among Us Crewmate","amonguscrewmate"],["Fall Guys Bean","fallguysbean"],["Hollow Knight","hollowknight"],["Madeline Celeste","madelineceleste"],["Harry Potter","harrypotter"],["Hermione Granger","hermionegranger"],["Ron Weasley","ronweasley"],["Albus Dumbledore","albusdumbledore"],["Rubeus Hagrid","rubeushagrid"],["Severus Snape","severussnape"],["Draco Malfoy","dracomalfoy"],["Luna Lovegood","lunalovegood"],["Neville Longbottom","nevillelongbottom"],["Percy Jackson","percyjackson"],["Annabeth Chase","annabethchase"],["Grover Underwood","groverunderwood"],["Nico di Angelo","nicodiangelo"],["Thalia Grace","thaliagrace"],["Frodo Baggins","frodobaggins"],["Samwise Gamgee","samwisegamgee"],["Bilbo Baggins","bilbobaggins"],["Alice in Wonderland","alicewonderland"],["Mad Hatter","madhatter"],["White Rabbit","whiterabbit"],["Cheshire Cat","cheshirecat"],["Peter Pan","peterpan"],["Tinker Bell","tinkerbell"],["Captain Hook","captainhook"],["Wendy Darling","wendydarling"],["Winnie the Pooh","winniethepooh"],["Pooh Bear","poohbear"],["Paddington Bear","paddingtonbear"],["Sherlock Holmes","sherlockholmes"],["Dr Watson","drwatson"],["John Watson","johnwatson"],["Little John","littlejohn"],["Pippi Longstocking","pippilongstocking"],["Matilda Wormwood","matildawormwood"],["Charlie Bucket","charliebucket"],["Oompa Loompa","oompaloompa"],["Dorothy Gale","dorothygale"],["Tin Woodman","tinwoodman"],["Tin Man","tinman"],["Cowardly Lion","cowardlylion"],["Lucy Pevensie","lucypevensie"],["Edmund Pevensie","edmundpevensie"],["Peter Pevensie","peterpevensie"],["Susan Pevensie","susanpevensie"],["Katniss Everdeen","katnisseverdeen"],["Peeta Mellark","peetamellark"],["Miles Tails Prower","milestailsprower"],["White Rabbit","whiterabbit"],["The Mad Hatter","madhatter"],["The Cheshire Cat","cheshirecat"]];
const entries = {};
for (const [aliases, arch, preset] of CHARACTERS) {
  const names = aliases.split('|');
  const token = names[0];
  entries[token] = { arch, preset, name: token, word: token };
  for (const alias of names) {
    entries[alias] = { arch, preset, name: token, word: alias };
  }
}
phraseAliases.sort((a, b) => b[0].length - a[0].length);
module.exports = { phraseAliases, entries };
