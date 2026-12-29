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
    words: {bonjour:'hello',salut:'hello',merci:'thanks',cherche:'looking',voudrais:'would',veux:'want',besoin:'need',montre:'show',montrez:'show',modèle:'model',modele:'model',modèles:'models',modeles:'models',dragon:'dragon',chat:'cat',chien:'dog',cheval:'horse',serpent:'snake',pomme:'apple',château:'castle',chateau:'castle',humain:'human',personne:'person',sorcier:'wizard',baguette:'wand',œuf:'egg',oeuf:'egg',yoshi:'yoshi',couleur:'color',couleurs:'colors',rouge:'red',bleu:'blue',verte:'green',vert:'green',noir:'black',blanc:'white',jaune:'yellow',violet:'purple',petit:'small',petite:'small',grand:'large',grande:'large',pascher:'cheap',prix:'price',disponible:'available',magasin:'store',acheter:'buy',impression:'printing',imprimer:'print',concevoir:'design',créer:'create',creer:'create',faire:'make',personnalisé:'custom',personnalise:'custom',manger:'eating',voler:'fly',combattre:'fighting',tenant:'holding',avec:'with',et:'and',ou:'or',quoi:'what',que:'what',quel:'which',où:'where',ou:'where',comment:'how',avez:'have',est:'is',sont:'are',un:'a',une:'a',le:'the',la:'the',les:'the',de:'of',dans:'in',pour:'for',mon:'my',ma:'my',votre:'your'}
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
    words: {olá:'hello',ola:'hello',oi:'hello',obrigado:'thanks',obrigada:'thanks',procuro:'looking',quero:'want',preciso:'need',modelo:'model',modelos:'models',dragão:'dragon',dragao:'dragon',gato:'cat',cachorro:'dog',cavalo:'horse',cobra:'snake',maçã:'apple',maca:'apple',castelo:'castle',humano:'human',pessoa:'person',mago:'wizard',varinha:'wand',ovo:'egg',cores:'colors',cor:'color',vermelho:'red',azul:'blue',verde:'green',preto:'black',branco:'white',amarelo:'yellow',roxo:'purple',pequeno:'small',grande:'large',barato:'cheap',preço:'price',preco:'price',disponível:'available',disponivel:'available',loja:'store',comprar:'buy',imprimir:'print',impressão:'printing',impressao:'printing',desenhar:'design',criar:'create',fazer:'make',personalizado:'custom',comer:'eating',voar:'fly',lutando:'fighting',segurando:'holding',com:'with',e:'and',ou:'or','o que':'what',qual:'which',onde:'where',como:'how',tem:'have',têm:'have',é:'is',são:'are',sao:'are',um:'a',uma:'a',o:'the',a:'the',os:'the',as:'the',de:'of',em:'in',para:'for',meu:'my',seu:'your'}
  },
  ja: {
    phrases: [['モデルはありますか', 'do you have models'],['モデルを探しています', 'i am looking for models'],['いくらですか', 'how much does it cost'],['見せてください', 'show me'],['色は何ですか', 'what colors']],
    words: {ドラゴン:'dragon',猫:'cat',犬:'dog',馬:'horse',蛇:'snake',りんご:'apple',城:'castle',人:'person',魔法使い:'wizard',杖:'wand',卵:'egg',色:'color',赤:'red',青:'blue',緑:'green',黒:'black',白:'white',黄色:'yellow',紫:'purple',小さい:'small',大きい:'large',安い:'cheap',価格:'price',店:'store',買う:'buy',印刷:'print',作る:'create',デザイン:'design',ありがとう:'thanks',こんにちは:'hello',探す:'looking',欲しい:'want',あります:'have',です:'is',と:'and',の:'of'}
  },
  zh: {
    phrases: [['有没有模型', 'do you have models'],['我在找', 'i am looking for'],['多少钱', 'how much does it cost'],['给我看看', 'show me'],['有什么颜色', 'what colors']],
    words: {龙:'dragon',龍:'dragon',猫:'cat',狗:'dog',马:'horse',蛇:'snake',苹果:'apple',城堡:'castle',人:'person',巫师:'wizard',魔杖:'wand',蛋:'egg',颜色:'color',红色:'red',蓝色:'blue',绿色:'green',黑色:'black',白色:'white',黄色:'yellow',紫色:'purple',小:'small',大:'large',便宜:'cheap',价格:'price',商店:'store',购买:'buy',打印:'print',制作:'create',设计:'design',谢谢:'thanks',你好:'hello',寻找:'looking',想要:'want',有:'have',和:'and'}
  },
  nl: { phrases:[['heeft u modellen van','do you have models of'],['ik zoek','i am looking for'],['ik wil graag','i would like'],['hoeveel kost','how much does it cost'],['laat me zien','show me']], words:{hallo:'hello',bedankt:'thanks',zoek:'looking',wil:'want',nodig:'need',model:'model',modellen:'models',draak:'dragon',kat:'cat',hond:'dog',paard:'horse',slang:'snake',appel:'apple',kasteel:'castle',tovenaar:'wizard',stok:'wand',kleuren:'colors',kleur:'color',rood:'red',blauw:'blue',groen:'green',zwart:'black',wit:'white',klein:'small',groot:'large',prijs:'price',winkel:'store',kopen:'buy',printen:'print',ontwerpen:'design',maken:'create',en:'and',met:'with',wat:'what',waar:'where',hoe:'how',heeft:'have',is:'is',de:'the',het:'the',een:'a',van:'of',voor:'for'} },
  hi: { phrases:[['क्या आपके पास','do you have'],['मुझे चाहिए','i want'],['मैं ढूँढ रहा हूँ','i am looking for'],['कितने का है','how much does it cost'],['दिखाइए','show me']], words:{नमस्ते:'hello',धन्यवाद:'thanks',मॉडल:'model',मॉडल्स:'models',ड्रैगन:'dragon',बिल्ली:'cat',कुत्ता:'dog',घोड़ा:'horse',साँप:'snake',सेब:'apple',किला:'castle',जादूगर:'wizard',छड़ी:'wand',रंग:'color',लाल:'red',नीला:'blue',हरा:'green',काला:'black',सफेद:'white',छोटा:'small',बड़ा:'large',कीमत:'price',दुकान:'store',खरीदना:'buy',छापना:'print',बनाना:'create',और:'and',साथ:'with',क्या:'what',कहाँ:'where',कैसे:'how',है:'is',हैं:'are',का:'of',के:'of',में:'in',मेरा:'my'} },
  ar: { phrases:[['هل لديكم نماذج','do you have models'],['أبحث عن','i am looking for'],['أريد','i want'],['كم السعر','how much does it cost'],['أرني','show me']], words:{مرحبا:'hello',شكرا:'thanks',نموذج:'model',نماذج:'models',تنين:'dragon',قطة:'cat',كلب:'dog',حصان:'horse',ثعبان:'snake',تفاحة:'apple',قلعة:'castle',ساحر:'wizard',عصا:'wand',ألوان:'colors',لون:'color',أحمر:'red',أزرق:'blue',أخضر:'green',أسود:'black',أبيض:'white',صغير:'small',كبير:'large',سعر:'price',متجر:'store',شراء:'buy',طباعة:'print',تصميم:'design',إنشاء:'create',و:'and',مع:'with',ما:'what',أين:'where',كيف:'how',هل:'do',في:'in',من:'from'} },
  ko: { phrases:[['모델이 있나요','do you have models'],['찾고 있어요','i am looking for'],['원해요','i want'],['얼마예요','how much does it cost'],['보여 주세요','show me']], words:{안녕하세요:'hello',감사합니다:'thanks',모델:'model',드래곤:'dragon',고양이:'cat',강아지:'dog',말:'horse',뱀:'snake',사과:'apple',성:'castle',마법사:'wizard',지팡이:'wand',색상:'color',빨강:'red',파랑:'blue',초록:'green',검정:'black',하양:'white',작은:'small',큰:'large',가격:'price',상점:'store',구매:'buy',인쇄:'print',디자인:'design',만들기:'create',그리고:'and',함께:'with',무엇:'what',어디:'where',어떻게:'how',있어요:'have'} }
};

function toEnglish(input) {
  let text = String(input || '').normalize('NFKC');
  for (const lang of Object.values(LANGUAGES)) {
    for (const [from, to] of lang.phrases.slice().sort((a, b) => b[0].length - a[0].length)) {
      text = text.replace(new RegExp(from, 'giu'), to);
    }
  }
    // Token-level replacements use Unicode boundaries so accents and non-Latin scripts work.
  const tokens = text.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu) || [text];
  text = tokens.map((token) => {
    if (!/^[\p{L}\p{N}]+$/u.test(token)) return token;
    const key = token.toLocaleLowerCase();
    for (const lang of Object.values(LANGUAGES)) if (lang.words[key]) return lang.words[key];
    return token;
  }).join('');
  return text;
}


const OUTPUT = {
  es: { hello:'Hola', 'i couldn\'t find':'No pude encontrar', 'in the Isaiah 3D store':'en la tienda Isaiah 3D', 'here are':'Aquí están', 'best matches':'mejores coincidencias', 'colors available now':'Colores disponibles ahora', 'please':'por favor', 'thank you':'gracias', 'i can help':'Puedo ayudar', 'i am looking for':'Estoy buscando', 'do you have':'¿Tienen', 'how much':'Cuánto cuesta', 'show me':'Muéstrame', 'model':'modelo', 'models':'modelos', 'dragon':'dragón', 'cat':'gato', 'dog':'perro', 'horse':'caballo', 'snake':'serpiente', 'apple':'manzana', 'castle':'castillo', 'wizard':'mago', 'wand':'varita', 'colors':'colores', 'color':'color', 'available':'disponible', 'price':'precio', 'store':'tienda', 'design':'diseñar', 'create':'crear', 'print':'imprimir', 'small':'pequeño', 'large':'grande', 'blue':'azul', 'red':'rojo', 'green':'verde', 'black':'negro', 'white':'blanco', 'and':'y', 'with':'con', 'from':'de', 'your':'tu', 'the':'el', 'a':'un' },
  fr: { hello:'Bonjour', 'i couldn\'t find':'Je n’ai pas trouvé', 'in the Isaiah 3D store':'dans la boutique Isaiah 3D', 'here are':'Voici', 'best matches':'meilleures correspondances', 'colors available now':'Couleurs disponibles actuellement', 'please':'s’il vous plaît', 'thank you':'merci', 'i can help':'Je peux aider', 'i am looking for':'Je cherche', 'do you have':'Avez-vous', 'how much':'Combien', 'show me':'Montrez-moi', 'model':'modèle', 'models':'modèles', 'dragon':'dragon', 'cat':'chat', 'dog':'chien', 'horse':'cheval', 'snake':'serpent', 'apple':'pomme', 'castle':'château', 'wizard':'sorcier', 'wand':'baguette', 'colors':'couleurs', 'color':'couleur', 'available':'disponible', 'price':'prix', 'store':'boutique', 'design':'concevoir', 'create':'créer', 'print':'imprimer', 'small':'petit', 'large':'grand', 'blue':'bleu', 'red':'rouge', 'green':'vert', 'black':'noir', 'white':'blanc', 'and':'et', 'with':'avec', 'from':'de', 'your':'votre', 'the':'le', 'a':'un' },
  de: { hello:'Hallo', 'i couldn\'t find':'Ich konnte nicht finden', 'in the Isaiah 3D store':'im Isaiah-3D-Shop', 'here are':'Hier sind', 'best matches':'passendsten Ergebnisse', 'colors available now':'Jetzt verfügbare Farben', 'please':'bitte', 'thank you':'danke', 'i can help':'Ich kann helfen', 'i am looking for':'Ich suche', 'do you have':'Haben Sie', 'how much':'Wie viel', 'show me':'Zeigen Sie mir', 'model':'Modell', 'models':'Modelle', 'dragon':'Drache', 'cat':'Katze', 'dog':'Hund', 'horse':'Pferd', 'snake':'Schlange', 'apple':'Apfel', 'castle':'Burg', 'wizard':'Zauberer', 'wand':'Zauberstab', 'colors':'Farben', 'color':'Farbe', 'available':'verfügbar', 'price':'Preis', 'store':'Geschäft', 'design':'entwerfen', 'create':'erstellen', 'print':'drucken', 'small':'klein', 'large':'groß', 'blue':'blau', 'red':'rot', 'green':'grün', 'black':'schwarz', 'white':'weiß', 'and':'und', 'with':'mit', 'from':'von', 'your':'dein', 'the':'der', 'a':'ein' },
  it: { hello:'Ciao', 'i couldn\'t find':'Non ho trovato', 'in the Isaiah 3D store':'nel negozio Isaiah 3D', 'here are':'Ecco', 'best matches':'migliori risultati', 'colors available now':'Colori disponibili ora', 'please':'per favore', 'thank you':'grazie', 'i can help':'Posso aiutarti', 'i am looking for':'Sto cercando', 'do you have':'Avete', 'how much':'Quanto costa', 'show me':'Mostrami', 'model':'modello', 'models':'modelli', 'dragon':'drago', 'cat':'gatto', 'dog':'cane', 'horse':'cavallo', 'snake':'serpente', 'apple':'mela', 'castle':'castello', 'wizard':'mago', 'wand':'bacchetta', 'colors':'colori', 'color':'colore', 'available':'disponibile', 'price':'prezzo', 'store':'negozio', 'design':'progettare', 'create':'creare', 'print':'stampare', 'small':'piccolo', 'large':'grande', 'blue':'blu', 'red':'rosso', 'green':'verde', 'black':'nero', 'white':'bianco', 'and':'e', 'with':'con', 'from':'da', 'your':'tuo', 'the':'il', 'a':'un' },
  pt: { hello:'Olá', 'i couldn\'t find':'Não consegui encontrar', 'in the Isaiah 3D store':'na loja Isaiah 3D', 'here are':'Aqui estão', 'best matches':'melhores resultados', 'colors available now':'Cores disponíveis agora', 'please':'por favor', 'thank you':'obrigado', 'i can help':'Posso ajudar', 'i am looking for':'Estou procurando', 'do you have':'Vocês têm', 'how much':'Quanto custa', 'show me':'Mostre-me', 'model':'modelo', 'models':'modelos', 'dragon':'dragão', 'cat':'gato', 'dog':'cachorro', 'horse':'cavalo', 'snake':'cobra', 'apple':'maçã', 'castle':'castelo', 'wizard':'mago', 'wand':'varinha', 'colors':'cores', 'color':'cor', 'available':'disponível', 'price':'preço', 'store':'loja', 'design':'desenhar', 'create':'criar', 'print':'imprimir', 'small':'pequeno', 'large':'grande', 'blue':'azul', 'red':'vermelho', 'green':'verde', 'black':'preto', 'white':'branco', 'and':'e', 'with':'com', 'from':'de', 'your':'seu', 'the':'o', 'a':'um' },
  nl: { hello:'Hallo', 'i couldn\'t find':'Ik kon niet vinden', 'here are':'Hier zijn', 'please':'alsjeblieft', 'thank you':'bedankt', 'model':'model', 'models':'modellen', 'dragon':'draak', 'cat':'kat', 'dog':'hond', 'horse':'paard', 'snake':'slang', 'apple':'appel', 'castle':'kasteel', 'colors':'kleuren', 'color':'kleur', 'price':'prijs', 'store':'winkel', 'and':'en', 'with':'met' },
  hi: { hello:'नमस्ते', 'i couldn\'t find':'मुझे नहीं मिला', 'here are':'ये रहे', 'please':'कृपया', 'thank you':'धन्यवाद', 'model':'मॉडल', 'models':'मॉडल', 'dragon':'ड्रैगन', 'cat':'बिल्ली', 'dog':'कुत्ता', 'horse':'घोड़ा', 'snake':'साँप', 'apple':'सेब', 'castle':'किला', 'colors':'रंग', 'color':'रंग', 'price':'कीमत', 'store':'दुकान', 'and':'और', 'with':'के साथ' },
  ar: { hello:'مرحباً', 'i couldn\'t find':'لم أتمكن من العثور على', 'here are':'إليك', 'please':'من فضلك', 'thank you':'شكراً', 'model':'نموذج', 'models':'نماذج', 'dragon':'تنين', 'cat':'قطة', 'dog':'كلب', 'horse':'حصان', 'snake':'ثعبان', 'apple':'تفاحة', 'castle':'قلعة', 'colors':'ألوان', 'color':'لون', 'price':'السعر', 'store':'المتجر', 'and':'و', 'with':'مع' },
  ko: { hello:'안녕하세요', 'i couldn\'t find':'찾을 수 없습니다', 'here are':'여기 있습니다', 'please':'부탁합니다', 'thank you':'감사합니다', 'model':'모델', 'models':'모델', 'dragon':'용', 'cat':'고양이', 'dog':'개', 'horse':'말', 'snake':'뱀', 'apple':'사과', 'castle':'성', 'colors':'색상', 'color':'색상', 'price':'가격', 'store':'상점', 'and':'그리고', 'with':'함께' },
  ja: { hello:'こんにちは', 'i couldn\'t find':'見つかりませんでした', 'here are':'こちらです', 'please':'お願いします', 'thank you':'ありがとうございます', 'model':'モデル', 'models':'モデル', 'dragon':'ドラゴン', 'cat':'猫', 'dog':'犬', 'horse':'馬', 'snake':'蛇', 'apple':'りんご', 'castle':'城', 'colors':'色', 'color':'色', 'price':'価格', 'store':'店', 'and':'と', 'with':'と' },
  zh: { hello:'你好', 'i couldn\'t find':'我没有找到', 'here are':'这些是', 'please':'请', 'thank you':'谢谢', 'model':'模型', 'models':'模型', 'dragon':'龙', 'cat':'猫', 'dog':'狗', 'horse':'马', 'snake':'蛇', 'apple':'苹果', 'castle':'城堡', 'colors':'颜色', 'color':'颜色', 'price':'价格', 'store':'商店', 'and':'和', 'with':'与' }
};
function toLanguage(input, locale) {
  const code = String(locale || 'en-US').slice(0,2).toLowerCase();
  const dict = OUTPUT[code]; if (!dict || !input) return String(input || '');
  let out = String(input);
  // Translate longer phrases first, then common individual words. Preserve URLs and numeric values.
  for (const [from,to] of Object.entries(dict).sort((a,b)=>b[0].length-a[0].length)) {
    const re = new RegExp('(^|[^\\p{L}\\p{N}])' + from + '(?=$|[^\\p{L}\\p{N}])', 'giu');
    out = out.replace(re, (_,prefix)=>prefix+to);
  }
  return out;
}


const LANGUAGE_NAMES = {
  es:'Spanish', fr:'French', de:'German', it:'Italian', pt:'Portuguese',
  ja:'Japanese', zh:'Chinese', nl:'Dutch', hi:'Hindi', ar:'Arabic', ko:'Korean',
  ru:'Russian', pl:'Polish', uk:'Ukrainian', tr:'Turkish', el:'Greek', sv:'Swedish',
  da:'Danish', nb:'Norwegian', no:'Norwegian', fi:'Finnish', cs:'Czech', ro:'Romanian',
  hu:'Hungarian', th:'Thai', vi:'Vietnamese', id:'Indonesian', ms:'Malay', fil:'Filipino',
  bn:'Bengali', ur:'Urdu', fa:'Persian', he:'Hebrew', sw:'Swahili', ta:'Tamil', te:'Telugu', mr:'Marathi'
};
const AI_MODEL = '@cf/zai-org/glm-4.7-flash';

function modelText(result) {
  const value = result?.response ?? result?.choices?.[0]?.message?.content ?? result?.result?.response;
  if (typeof value !== 'string' || !value.trim()) return '';
  return value.trim().replace(/^\x60\x60\x60(?:json|text)?\s*/i, '').replace(/\s*\x60\x60\x60$/, '').trim();
}

async function runLanguageModel(ai, system, user, maxTokens = 700) {
  if (!ai || typeof ai.run !== 'function') return '';
  const result = await ai.run(AI_MODEL, {
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    max_completion_tokens: maxTokens,
    reasoning_effort: 'none',
    chat_template_kwargs: { enable_thinking: false },
    temperature: 0.1
  });
  return modelText(result);
}

// Convert any supported language, dialect, informal phrasing, spelling variation, or voice-transcription
// into faithful, plain English so the store's existing catalog and order logic can process it.
async function understandInput(input, ai) {
  const original = String(input || '').normalize('NFKC').slice(0, 900).trim();
  if (!original) return '';
  try {
    const normalized = await runLanguageModel(ai,
      'You are a faithful multilingual interpreter for a 3D-printing store assistant. Translate the user message into clear, natural English and normalize informal wording, regional dialect, slang, spelling mistakes, transliteration, and speech-recognition errors when the intended meaning is clear. Preserve the exact intent, negation, quantities, prices, dimensions, units, colours, product/model names, character names, materials, and relationships/actions such as holding, eating, riding, wearing, fighting, or flying. Do not answer the user. Do not add details, guesses, constraints, or explanations. If a phrase is genuinely ambiguous, keep the ambiguous wording rather than inventing a meaning. Return only the normalized English message.',
      original, 500);
    return normalized ? normalized.slice(0, 1000) : toEnglish(original);
  } catch {
    return toEnglish(original);
  }
}

// Translate the assistant's human-readable text naturally. Structured product data and URLs are
// intentionally kept outside this function so names, prices, inventory, and links remain exact.
async function translateAssistantFields(fields, locale, ai) {
  const code = String(locale || 'en-US').split('-')[0].toLowerCase();
  if (!fields?.length || code === 'en') return fields || [];
  const target = LANGUAGE_NAMES[code] || String(locale);
  try {
    const source = JSON.stringify(fields.map((v) => String(v ?? '')));
    const translated = await runLanguageModel(ai,
      'You are a professional translator. Translate every string in the supplied JSON array into ' + target + '. Preserve meaning, tone, punctuation, line breaks, numbers, prices, measurements, product names, brand names, character names, and technical terms. Do not summarize, omit, add commentary, or change the array order. Return only a valid JSON array of strings.',
      source, 1200);
    const parsed = JSON.parse(translated);
    if (Array.isArray(parsed) && parsed.length === fields.length && parsed.every((v) => typeof v === 'string')) return parsed;
  } catch {
    // The offline phrase dictionary remains a fallback if AI is unavailable or returns invalid output.
  }
  return fields.map((v) => toLanguage(v, locale));
}

module.exports = {
  toEnglish, toLanguage, understandInput, translateAssistantFields,
  supportedLanguages: Object.keys(LANGUAGE_NAMES)
};
