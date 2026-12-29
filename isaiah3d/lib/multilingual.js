'use strict';

// Lightweight, offline multilingual query normalization for the store assistant.
// It translates common shopping intents and 3D-printing/product vocabulary into English
// before the existing catalog matcher runs. Product names not in these dictionaries are
// left intact. This is deliberately a fallback, not a claim of full machine translation.

const LANGUAGES = {
  es: {
    phrases: [
      ['tienen modelos de', 'do you have models of'], ['tienes modelos de', 'do you have models of'],
      ['hay modelos de', 'are there models of'], ['estoy buscando', 'i am looking for'],
      ['quiero comprar', 'i want to buy'], ['me gustaría', 'i would like'],
      ['cuánto cuesta', 'how much does it cost'], ['cuanto cuesta', 'how much does it cost'],
      ['qué colores', 'what colors'], ['que colores', 'what colors'],
      ['muéstrame', 'show me'], ['muestrame', 'show me'], ['por favor', 'please'],
      ['hecho a medida', 'custom'], ['para imprimir', 'for printing']
    ],
    words: {hola:'hello',buenas:'hello',gracias:'thanks',busco:'looking',quiero:'want',necesito:'need',muestra:'show',muestre:'show',modelo:'model',modelos:'models',figura:'figure',figuras:'figures',dragón:'dragon',dragon:'dragon',gato:'cat',perro:'dog',caballo:'horse',serpiente:'snake',manzana:'apple',castillo:'castle',humano:'human',persona:'person',mago:'wizard',varita:'wand',huevo:'egg',yoshi:'yoshi',colores:'colors',color:'color',rojo:'red',roja:'red',azul:'blue',verde:'green',negro:'black',negra:'black',blanco:'white',blanca:'white',amarillo:'yellow',morado:'purple',pequeño:'small',pequeña:'small',grande:'large',barato:'cheap',barata:'cheap',precio:'price',precios:'prices',disponible:'available',disponibles:'available',tienda:'store',comprar:'buy',impresión:'printing',impresion:'printing',imprimir:'print',diseñar:'design',crear:'create',hacer:'make',personalizado:'custom',personalizada:'custom',comer:'eating',volando:'flying',volar:'fly',luchando:'fighting',lucha:'fight',sosteniendo:'holding',con:'with',y:'and',o:'or',qué:'what',que:'what',cuál:'which',cual:'which',dónde:'where',donde:'where',cómo:'how',como:'how',tienen:'have',tiene:'has',hay:'there',una:'a',un:'a',el:'the',la:'the',los:'the',las:'the',de:'of',en:'in',para:'for',mi:'my',tu:'your',su:'your',es:'is',son:'are'}
  },
  fr: {
    phrases: [['est-ce que vous avez', 'do you have'],['je cherche', 'i am looking for'],['je voudrais', 'i would like'],['combien ça coûte', 'how much does it cost'],['combien ca coute', 'how much does it cost'],['quelles couleurs', 'what colors'],['montrez-moi', 'show me'],['s il vous plaît', 'please'],['sur mesure', 'custom'],['à imprimer', 'for printing']],
    words: {bonjour:'hello',salut:'hello',merci:'thanks',cherche:'looking',voudrais:'would',veux:'want',besoin:'need',montre:'show',montrez:'show',modèle:'model',modele:'model',modèles:'models',modeles:'models',dragon:'dragon',chat:'cat',chien:'dog',cheval:'horse',serpent:'snake',pomme:'apple',château:'castle',chateau:'castle',humain:'human',personne:'person',sorcier:'wizard',baguette:'wand',œuf:'egg',oeuf:'egg',yoshi:'yoshi',couleur:'color',couleurs:'colors',rouge:'red',bleu:'blue',verte:'green',vert:'green',noir:'black',blanc:'white',jaune:'yellow',violet:'purple',petit:'small',petite:'small',grand:'large',grande:'large',pascher:'cheap',prix:'price',disponible:'available',magasin:'store',acheter:'buy',impression:'printing',imprimer:'print',concevoir:'design',créer:'create',creer:'create',faire:'make',personnalisé:'custom',personnalise:'custom',manger:'eating',voler:'fly',combattre:'fighting',tenant:'holding',avec:'with',et:'and',ou:'or',quoi:'what',que:'what',quel:'which',où:'where',ou:'where',comment:'how',avez:'have',avez-vous:'have',est:'is',sont:'are',un:'a',une:'a',le:'the',la:'the',les:'the',de:'of',dans:'in',pour:'for',mon:'my',ma:'my',votre:'your'}
  },
  de: {
    phrases: [['haben sie modelle von', 'do you have models of'],['ich suche', 'i am looking for'],['ich möchte', 'i would like'],['wie viel kostet', 'how much does it cost'],['welche farben', 'what colors'],['zeigen sie mir', 'show me'],['zum drucken', 'for printing']],
    words: {hallo:'hello',danke:'thanks',suche:'looking',möchte:'want',mochte:'want',will:'want',brauche:'need',zeige:'show',modell:'model',modelle:'models',drache:'dragon',katze:'cat',hund:'dog',pferd:'horse',schlange:'snake',apfel:'apple',burg:'castle',mensch:'human',person:'person',zauberer:'wizard',stab:'wand',ei:'egg',farben:'colors',farbe:'color',rot:'red',blau:'blue',grün:'green',gruen:'green',schwarz:'black',weiß:'white',weiss:'white',gelb:'yellow',lila:'purple',klein:'small',groß:'large',gross:'large',günstig:'cheap',guenstig:'cheap',preis:'price',verfügbar:'available',verfuegbar:'available',laden:'store',kaufen:'buy',drucken:'print',druck:'printing',entwerfen:'design',erstellen:'create',machen:'make',individuell:'custom',essen:'eating',fliegen:'fly',kämpfen:'fighting',kaempfen:'fighting',halten:'holding',mit:'with',und:'and',oder:'or',was:'what',welche:'which',wo:'where',wie:'how',haben:'have',hat:'has',ist:'is',sind:'are',ein:'a',eine:'a',der:'the',die:'the',das:'the',von:'of',in:'in',für:'for',fuer:'for',mein:'my',dein:'your',ihr:'your'}
  },
  it: {
    phrases: [['avete modelli di', 'do you have models of'],['sto cercando', 'i am looking for'],['vorrei', 'i would like'],['quanto costa', 'how much does it cost'],['quali colori', 'what colors'],['mostrami', 'show me']],
    words: {ciao:'hello',grazie:'thanks',cerco:'looking',voglio:'want',vorrei:'would',serve:'need',modello:'model',modelli:'models',drago:'dragon',gatto:'cat',cane:'dog',cavallo:'horse',serpente:'snake',mela:'apple',castello:'castle',umano:'human',persona:'person',mago:'wizard',bacchetta:'wand',uovo:'egg',colori:'colors',colore:'color',rosso:'red',rossa:'red',blu:'blue',verde:'green',nero:'black',bianco:'white',giallo:'yellow',viola:'purple',piccolo:'small',grande:'large',economico:'cheap',prezzo:'price',disponibile:'available',negozio:'store',comprare:'buy',stampare:'print',stampa:'printing',progettare:'design',creare:'create',fare:'make',personalizzato:'custom',mangiare:'eating',volare:'fly',combattere:'fighting',con:'with',e:'and',o:'or',cosa:'what',quale:'which',dove:'where',come:'how',avete:'have',ha:'has',è:'is',sono:'are',un:'a',una:'a',il:'the',la:'the',i:'the',le:'the',di:'of',in:'in',per:'for',mio:'my',tuo:'your'}
  },
  pt: {
    phrases: [['vocês têm modelos de', 'do you have models of'],['voce tem modelos de', 'do you have models of'],['estou procurando', 'i am looking for'],['eu gostaria', 'i would like'],['quanto custa', 'how much does it cost'],['quais cores', 'what colors'],['mostre me', 'show me']],
    words: {olá:'hello',ola:'hello',oi:'hello',obrigado:'thanks',obrigada:'thanks',procuro:'looking',quero:'want',preciso:'need',modelo:'model',modelos:'models',dragão:'dragon',dragao:'dragon',gato:'cat',cachorro:'dog',cavalo:'horse',cobra:'snake',maçã:'apple',maca:'apple',castelo:'castle',humano:'human',pessoa:'person',mago:'wizard',varinha:'wand',ovo:'egg',cores:'colors',cor:'color',vermelho:'red',azul:'blue',verde:'green',preto:'black',branco:'white',amarelo:'yellow',roxo:'purple',pequeno:'small',grande:'large',barato:'cheap',preço:'price',preco:'price',disponível:'available',disponivel:'available',loja:'store',comprar:'buy',imprimir:'print',impressão:'printing',impressao:'printing',desenhar:'design',criar:'create',fazer:'make',personalizado:'custom',comer:'eating',voar:'fly',lutando:'fighting',segurando:'holding',com:'with',e:'and',ou:'or',o que:'what',qual:'which',onde:'where',como:'how',tem:'have',têm:'have',é:'is',são:'are',sao:'are',um:'a',uma:'a',o:'the',a:'the',os:'the',as:'the',de:'of',em:'in',para:'for',meu:'my',seu:'your'}
  },
  ja: {
    phrases: [['モデルはありますか', 'do you have models'],['モデルを探しています', 'i am looking for models'],['いくらですか', 'how much does it cost'],['見せてください', 'show me'],['色は何ですか', 'what colors']],
    words: {ドラゴン:'dragon',猫:'cat',犬:'dog',馬:'horse',蛇:'snake',りんご:'apple',城:'castle',人:'person',魔法使い:'wizard',杖:'wand',卵:'egg',色:'color',赤:'red',青:'blue',緑:'green',黒:'black',白:'white',黄色:'yellow',紫:'purple',小さい:'small',大きい:'large',安い:'cheap',価格:'price',店:'store',買う:'buy',印刷:'print',作る:'create',デザイン:'design',ありがとう:'thanks',こんにちは:'hello',探す:'looking',欲しい:'want',あります:'have',です:'is',と:'and',の:'of'}
  },
  zh: {
    phrases: [['有没有模型', 'do you have models'],['我在找', 'i am looking for'],['多少钱', 'how much does it cost'],['给我看看', 'show me'],['有什么颜色', 'what colors']],
    words: {龙:'dragon',龍:'dragon',猫:'cat',狗:'dog',马:'horse',蛇:'snake',苹果:'apple',城堡:'castle',人:'person',巫师:'wizard',魔杖:'wand',蛋:'egg',颜色:'color',红色:'red',蓝色:'blue',绿色:'green',黑色:'black',白色:'white',黄色:'yellow',紫色:'purple',小:'small',大:'large',便宜:'cheap',价格:'price',商店:'store',购买:'buy',打印:'print',制作:'create',设计:'design',谢谢:'thanks',你好:'hello',寻找:'looking',想要:'want',有:'have',和:'and'}
  }
};

function toEnglish(input) {
  let text = String(input || '');
  const folded = text.normalize('NFKC').toLowerCase();
  // Replace longer phrases first, preserving the remainder of the customer's product description.
  for (const lang of Object.values(LANGUAGES)) {
    for (const [from, to] of lang.phrases.slice().sort((a, b) => b[0].length - a[0].length)) {
      const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      text = text.replace(new RegExp(escaped, 'giu'), to);
    }
  }
  // Token-level replacements use Unicode boundaries so accents and non-Latin scripts work.
  const tokens = text.match(/[\\p{L}\\p{N}]+|[^\\p{L}\\p{N}]+/gu) || [text];
  text = tokens.map((token) => {
    if (!/^[\\p{L}\\p{N}]+$/u.test(token)) return token;
    const key = token.toLocaleLowerCase();
    for (const lang of Object.values(LANGUAGES)) if (lang.words[key]) return lang.words[key];
    return token;
  }).join('');
  return text;
}

module.exports = { toEnglish, supportedLanguages: Object.keys(LANGUAGES) };
