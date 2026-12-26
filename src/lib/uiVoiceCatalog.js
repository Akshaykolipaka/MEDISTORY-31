/**
 * Full-UI voice catalog for Medistory.
 *
 * When a user asks about a page, tab, button, or control ("where is...", "show me...",
 * "what is...", "find...", "open...", "how do I..."), the voice assistant searches this
 * catalog plus the live controls on the current page, then navigates to and highlights
 * the match with a brief 1-2 sentence answer.
 */

const UI_QUESTION_PREFIX = new RegExp(
  '^(?:please\\s+|can you\\s+|could you\\s+|hey\\s+)?' +
    '(?:where(?:\\s+is|\\s+are|\\s+can\\s+i\\s+(?:find|see|upload|change|view)|\\s+do\\s+i\\s+(?:find|see|upload|change|go))?' +
    '|show(?:\\s+me)?|what(?:\\s+is|\\s+are|\\s+does)|whats|find|locate|open|go\\s+to|take\\s+me\\s+to|navigate\\s+to' +
    '|how\\s+(?:do|can)\\s+i|which\\s+button|tell\\s+me\\s+(?:about|where)|explain|highlight|focus(?:\\s+on)?)\\b',
  'i'
)

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'my', 'me', 'is', 'are', 'to', 'of', 'in', 'on', 'for', 'please', 'where', 'show', 'what',
  'whats', 'find', 'locate', 'open', 'go', 'take', 'how', 'do', 'does', 'can', 'i', 'you', 'button', 'page',
  'tab', 'section', 'option', 'this', 'that', 'it', 'and', 'or', 'app', 'tell', 'about', 'which',
  'there', 'here', 'see', 'view', 'navigate', 'highlight', 'focus', 'could', 'would', 'want', 'need',
])

function doctorChartRoute(ctx, tab) {
  const match = /^\/doctor\/patients\/([^/?#]+)/.exec(ctx?.pathname || '')
  if (ctx?.role !== 'doctor' || !match) return null
  return `/doctor/patients/${match[1]}?tab=${tab}`
}

const historyRoute = (ctx) =>
  doctorChartRoute(ctx, 'timeline') || (ctx.role === 'patient' ? '/patient/history' : null)

export const UI_VOICE_CATALOG = [
  // ---------- Patient ----------
  {
    id: 'patient-dashboard', title: 'Dashboard', roles: ['patient'], route: '/patient', selectors: ['main'],
    synonymsHi: ["डैशबोर्ड", "मेरा डैशबोर्ड", "dashboard dikhao"], synonymsTe: ["డాష్‌బోర్డ్", "డాష్బోర్డ్", "నా డాష్‌బోర్డ్", "dashboard chupinchu"],
    titles: { 'hi-IN': "डैशबोर्ड", 'te-IN': "డాష్‌బోర్డ్" }, descriptions: { 'hi-IN': "आपका डैशबोर्ड आपकी सेहत का सार, रिपोर्ट की गिनती और नवीनतम वाइटल्स दिखाता है।", 'te-IN': "మీ డాష్‌బోర్డ్ మీ ఆరోగ్య సారాంశం, రిపోర్టుల సంఖ్య మరియు తాజా వైటల్స్ చూపిస్తుంది." },
    synonyms: ['dashboard', 'patient dashboard', 'home page', 'health summary', 'my health story', 'overview'],
    description: 'Your Dashboard shows your health summary, report counts, and latest vitals.',
  },
  {
    id: 'latest-vitals', title: 'Latest Vitals', roles: ['patient'], route: '/patient',
    synonymsHi: ["लेटेस्ट वाइटल्स", "वाइटल्स", "नवीनतम वाइटल्स", "तापमान", "वजन", "vitals dikhao"], synonymsTe: ["లేటెస్ట్ వైటల్స్", "వైటల్స్", "తాజా వైటల్స్", "ఉష్ణోగ్రత", "బరువు"],
    titles: { 'hi-IN': "लेटेस्ट वाइटल्स", 'te-IN': "లేటెస్ట్ వైటల్స్" }, descriptions: { 'hi-IN': "डैशबोर्ड पर लेटेस्ट वाइटल्स अपलोड की गई रिपोर्ट से आपका नवीनतम तापमान, वजन, ब्लड प्रेशर और ब्लड शुगर दिखाता है।", 'te-IN': "డాష్‌బోర్డ్‌లోని లేటెస్ట్ వైటల్స్ అప్‌లోడ్ చేసిన రిపోర్టుల నుండి మీ తాజా ఉష్ణోగ్రత, బరువు, రక్తపోటు మరియు రక్తంలో చక్కెర చూపిస్తుంది." },
    selectors: ['[data-testid="patient-latest-vitals"]', '[data-testid="interactive-vitals-grid"]'],
    synonyms: ['latest vitals', 'vitals', 'vital signs', 'temperature', 'weight', 'blood pressure card', 'blood sugar card'],
    description: 'Latest Vitals on your Dashboard shows your most recent temperature, weight, blood pressure, and blood sugar from uploaded reports.',
  },
  {
    id: 'dashboard-upload', title: 'Upload report button', roles: ['patient'], route: '/patient',
    synonymsHi: ["अपलोड रिपोर्ट बटन", "डैशबोर्ड अपलोड"], synonymsTe: ["అప్‌లోడ్ రిపోర్ట్ బటన్", "డాష్‌బోర్డ్ అప్‌లోడ్"],
    titles: { 'hi-IN': "अपलोड रिपोर्ट बटन", 'te-IN': "అప్‌లోడ్ రిపోర్ట్ బటన్" }, descriptions: { 'hi-IN': "डैशबोर्ड पर अपलोड रिपोर्ट बटन My Documents खोलता है, जहाँ अपलोड पैनल तैयार रहता है।", 'te-IN': "డాష్‌బోర్డ్‌లోని అప్‌లోడ్ రిపోర్ట్ బటన్ My Documents తెరుస్తుంది, అక్కడ అప్‌లోడ్ ప్యానెల్ సిద్ధంగా ఉంటుంది." },
    selectors: ['[data-testid="dashboard-upload-cta"]'],
    synonyms: ['upload report button', 'dashboard upload'],
    description: 'The Upload report button on your Dashboard opens My Documents with the upload panel ready.',
  },
  {
    id: 'my-history', title: 'My History', roles: ['patient'], route: '/patient/history',
    synonymsHi: ["मेरा इतिहास", "इतिहास", "मेरी हिस्ट्री", "हिस्ट्री", "मेडिकल हिस्ट्री", "मेरा इतिहास दिखाओ", "meri history", "itihaas"], synonymsTe: ["నా చరిత్ర", "చరిత్ర", "నా హిస్టరీ", "హిస్టరీ", "వైద్య చరిత్ర", "naa history"],
    titles: { 'hi-IN': "मेरा इतिहास", 'te-IN': "నా చరిత్ర" }, descriptions: { 'hi-IN': "My History में आपका 3D बॉडी मैप, साल चुनने वाला Years ड्रॉपडाउन और उस साल के नुस्खे, प्रभावित अंग, दवाइयाँ और डॉक्टर दिखते हैं।", 'te-IN': "My Historyలో మీ 3D బాడీ మ్యాప్, సంవత్సరం ఎంచుకునే Years డ్రాప్‌డౌన్ మరియు ఆ సంవత్సరపు ప్రిస్క్రిప్షన్లు, ప్రభావిత శరీర భాగాలు, మందులు మరియు వైద్యులు కనిపిస్తాయి." },
    selectors: ['[data-testid="timeline-anatomy-sync"]', '#anatomy'],
    synonyms: ['my history', 'history', 'health history', 'medical history', 'timeline', 'health timeline'],
    description: "My History shows your 3D body map, a Years dropdown with that year's prescriptions, and your affected body parts, tablets, and doctors.",
  },
  {
    id: 'anatomy-3d', title: '3D Human Anatomy model', roles: ['patient', 'doctor'],
    synonymsHi: ["3डी मॉडल", "3d मॉडल", "शरीर का मॉडल", "एनाटॉमी", "बॉडी मैप", "शरीर", "3d model dikhao"], synonymsTe: ["3డీ మోడల్", "3d మోడల్", "శరీర మోడల్", "అనాటమీ", "బాడీ మ్యాప్", "శరీరం"],
    titles: { 'hi-IN': "3D मानव शरीर मॉडल", 'te-IN': "3D మానవ శరీర మోడల్" }, descriptions: { 'hi-IN': "3D मानव शरीर मॉडल किसी नुस्खे या अंग पर क्लिक करने पर उससे जुड़े शरीर के हिस्से हाइलाइट करता है।", 'te-IN': "3D మానవ శరీర మోడల్ ప్రిస్క్రిప్షన్ లేదా శరీర భాగంపై క్లిక్ చేసినప్పుడు సంబంధిత భాగాలను హైలైట్ చేస్తుంది." },
    route: (ctx) => doctorChartRoute(ctx, 'anatomy') || (ctx.role === 'patient' ? '/patient/history' : null),
    selectors: ['[data-testid="anatomy-explorer"]', '[data-testid="anatomy-3d-stage"]'],
    synonyms: ['3d model', '3d body', '3d anatomy', 'anatomy', 'anatomy explorer', 'body map', '3d human anatomy', 'human body', 'body model', '3d human anatomy explorer'],
    description: 'The 3D Human Anatomy model highlights the body parts linked to your records when you click a prescription or body part.',
  },
  {
    id: 'years-dropdown', title: 'Years dropdown', roles: ['patient', 'doctor'], route: historyRoute,
    synonymsHi: ["साल ड्रॉपडाउन", "वर्ष", "साल चुनें", "साल", "saal dropdown"], synonymsTe: ["సంవత్సరాల డ్రాప్‌డౌన్", "సంవత్సరం", "ఇయర్ డ్రాప్‌డౌన్", "సంవత్సరం ఎంచుకోండి"],
    titles: { 'hi-IN': "Years ड्रॉपडाउन", 'te-IN': "Years డ్రాప్‌డౌన్" }, descriptions: { 'hi-IN': "Years ड्रॉपडाउन My History को एक साल तक सीमित करता है और उस साल के नुस्खे दिखाता है।", 'te-IN': "Years డ్రాప్‌డౌన్ My Historyని ఒక సంవత్సరానికి పరిమితం చేసి ఆ సంవత్సరపు ప్రిస్క్రిప్షన్లను చూపిస్తుంది." },
    selectors: ['[data-testid="history-year-select"]', '#history-year-select'],
    synonyms: ['years dropdown', 'year dropdown', 'years', 'year selector', 'select year', 'year filter'],
    description: "The Years dropdown filters My History to one year and lists that year's prescriptions.",
  },
  {
    id: 'prescriptions-reports', title: 'Prescriptions & Reports', roles: ['patient', 'doctor'], route: historyRoute,
    synonymsHi: ["नुस्खे", "पर्चे", "प्रिस्क्रिप्शन", "नुस्खे और रिपोर्ट", "दवाई पर्ची", "nuskhe"], synonymsTe: ["ప్రిస్క్రిప్షన్లు", "ప్రిస్క్రిప్షన్", "మందుల చీటీ", "ప్రిస్క్రిప్షన్లు మరియు రిపోర్టులు"],
    titles: { 'hi-IN': "Prescriptions & Reports", 'te-IN': "Prescriptions & Reports" }, descriptions: { 'hi-IN': "Prescriptions & Reports चुने हुए साल के दस्तावेज़ दिखाता है, और किसी पर क्लिक करने से उसका अंग 3D मॉडल पर हाइलाइट होता है।", 'te-IN': "Prescriptions & Reports ఎంచుకున్న సంవత్సరపు పత్రాలను చూపిస్తుంది, ఒకదానిపై క్లిక్ చేస్తే దాని శరీర భాగం 3D మోడల్‌పై హైలైట్ అవుతుంది." },
    selectors: ['[data-testid="year-prescriptions-list"]', '[data-testid="prescription-card"]', '[data-testid="empty-year-prescriptions"]'],
    synonyms: ['prescriptions and reports', 'prescriptions', 'prescription list', 'reports list', 'year prescriptions'],
    description: "Prescriptions & Reports lists the selected year's documents, and clicking one highlights its body part on the 3D model.",
  },
  {
    id: 'body-parts-affected', title: 'Body Parts Affected', roles: ['patient', 'doctor'], route: historyRoute,
    synonymsHi: ["प्रभावित अंग", "प्रभावित शरीर के अंग", "शरीर के अंग"], synonymsTe: ["ప్రభావిత శరీర భాగాలు", "శరీర భాగాలు"],
    titles: { 'hi-IN': "Body Parts Affected", 'te-IN': "Body Parts Affected" }, descriptions: { 'hi-IN': "Body Parts Affected चुने हुए साल में दर्ज शरीर के अंग दिखाता है, और किसी पर क्लिक करने से वह 3D मॉडल पर हाइलाइट होता है।", 'te-IN': "Body Parts Affected ఎంచుకున్న సంవత్సరంలో నమోదైన శరీర భాగాలను చూపిస్తుంది, ఒకదానిపై క్లిక్ చేస్తే అది 3D మోడల్‌పై హైలైట్ అవుతుంది." },
    selectors: ['[data-testid="section-body-parts-affected"]'],
    synonyms: ['body parts affected', 'affected body parts', 'body parts', 'affected parts'],
    description: "Body Parts Affected lists the body parts mentioned in the selected year, and clicking one highlights it on the 3D model.",
  },
  {
    id: 'tablets-used', title: 'Tablets Used', roles: ['patient', 'doctor'], route: historyRoute,
    synonymsHi: ["इस्तेमाल की गई दवाइयाँ", "दवाइयाँ", "गोलियाँ", "दवाई सूची", "davaiyan"], synonymsTe: ["వాడిన మందులు", "మందులు", "మాత్రలు", "మందుల జాబితా"],
    titles: { 'hi-IN': "Tablets Used", 'te-IN': "Tablets Used" }, descriptions: { 'hi-IN': "Tablets Used चुने हुए साल में दर्ज दवाइयाँ उनके स्रोत दस्तावेज़ के लिंक के साथ दिखाता है।", 'te-IN': "Tablets Used ఎంచుకున్న సంవత్సరంలో నమోదైన మందులను వాటి మూల పత్రాల లింకులతో చూపిస్తుంది." },
    selectors: ['[data-testid="section-tablets-used"]'],
    synonyms: ['tablets used', 'tablets', 'medicines used', 'medications list', 'medicines list'],
    description: "Tablets Used lists the medicines documented in the selected year, with links to their source documents.",
  },
  {
    id: 'doctors-consulted', title: 'Previous Doctors Consulted', roles: ['patient', 'doctor'], route: historyRoute,
    synonymsHi: ["पिछले डॉक्टर", "डॉक्टर", "परामर्श किए डॉक्टर", "मेरे डॉक्टर"], synonymsTe: ["గత వైద్యులు", "మునుపటి వైద్యులు", "వైద్యులు", "నా వైద్యులు"],
    titles: { 'hi-IN': "Previous Doctors Consulted", 'te-IN': "Previous Doctors Consulted" }, descriptions: { 'hi-IN': "Previous Doctors Consulted चुने हुए साल के दस्तावेज़ों में दर्ज डॉक्टर और अस्पताल दिखाता है।", 'te-IN': "Previous Doctors Consulted ఎంచుకున్న సంవత్సరపు పత్రాలలో నమోదైన వైద్యులు మరియు ఆసుపత్రులను చూపిస్తుంది." },
    selectors: ['[data-testid="section-doctors-consulted"]'],
    synonyms: ['previous doctors consulted', 'previous doctors', 'doctors consulted', 'my doctors', 'doctors list'],
    description: "Previous Doctors Consulted lists the doctors and hospitals named in the selected year's documents.",
  },
  {
    id: 'anatomy-views', title: '3D view controls', roles: ['patient', 'doctor'],
    synonymsHi: ["3डी व्यू", "घुमाएँ", "आगे का दृश्य", "पीछे का दृश्य", "रीसेट"], synonymsTe: ["3డీ వ్యూ", "తిప్పండి", "ముందు వీక్షణ", "వెనుక వీక్షణ", "రీసెట్"],
    titles: { 'hi-IN': "3D व्यू नियंत्रण", 'te-IN': "3D వ్యూ నియంత్రణలు" }, descriptions: { 'hi-IN': "3D मॉडल के नीचे के नियंत्रण Anterior, Posterior और Lateral दृश्य बदलते हैं, प्रभावित अंग हाइलाइट करते हैं या व्यू रीसेट करते हैं।", 'te-IN': "3D మోడల్ కింద ఉన్న నియంత్రణలు Anterior, Posterior మరియు Lateral వీక్షణలను మారుస్తాయి, ప్రభావిత భాగాలను హైలైట్ చేస్తాయి లేదా వ్యూను రీసెట్ చేస్తాయి." },
    route: (ctx) => doctorChartRoute(ctx, 'anatomy') || (ctx.role === 'patient' ? '/patient/history' : null),
    selectors: ['[aria-label="3D anatomy camera views"]'],
    synonyms: ['anterior', 'posterior', 'lateral', 'rotate', 'reset 3d view', '3d controls', 'highlight affected', 'rotate model'],
    description: 'The controls under the 3D model switch between Anterior, Posterior, and Lateral views, highlight affected parts, or reset the view.',
  },
  {
    id: 'lab-trends', title: 'Lab Trends', roles: ['patient'], route: '/patient/trends',
    synonymsHi: ["लैब ट्रेंड्स", "लैब ट्रेंड", "लैब ग्राफ", "ट्रेंड", "ग्राफ", "lab trend dikhao"], synonymsTe: ["ల్యాబ్ ట్రెండ్స్", "ల్యాబ్ ట్రెండ్", "ల్యాబ్ గ్రాఫ్", "ట్రెండ్స్", "గ్రాఫ్"],
    titles: { 'hi-IN': "Lab Trends", 'te-IN': "Lab Trends" }, descriptions: { 'hi-IN': "Lab Trends दिखाता है कि आपकी लैब वैल्यू और वाइटल्स, जिनमें ब्लड प्रेशर भी है, रिपोर्टों के बीच कैसे बदलते हैं।", 'te-IN': "Lab Trends మీ ల్యాబ్ విలువలు మరియు వైటల్స్, రక్తపోటుతో సహా, రిపోర్టుల మధ్య ఎలా మారాయో చూపిస్తుంది." },
    selectors: ['main .recharts-wrapper', 'main'],
    synonyms: ['lab trends', 'lab trend', 'trends', 'lab graphs', 'lab graph', 'trend graph', 'blood pressure trend', 'charts', 'graphs'],
    description: 'Lab Trends charts how your lab values and vitals, including blood pressure, change across your uploaded reports.',
  },
  {
    id: 'ask-ai', title: 'Ask Medistory AI', roles: ['patient'], route: '/patient/chat',
    synonymsHi: ["एआई से पूछें", "ए आई", "चैट", "मेडिस्टोरी एआई", "ai se pucho"], synonymsTe: ["ఏఐ ని అడగండి", "ఏఐ", "చాట్", "మెడిస్టోరీ ఏఐ"],
    titles: { 'hi-IN': "Ask Medistory AI", 'te-IN': "Ask Medistory AI" }, descriptions: { 'hi-IN': "Ask Medistory AI केवल आपकी अपलोड की गई मेडिकल रिपोर्ट के आधार पर, स्रोतों के साथ जवाब देता है।", 'te-IN': "Ask Medistory AI మీరు అప్‌లోడ్ చేసిన వైద్య రిపోర్టుల ఆధారంగా మాత్రమే, మూలాలతో సమాధానం ఇస్తుంది." },
    selectors: ['main textarea', 'main form', 'main'],
    synonyms: ['ask medistory ai', 'ask ai', 'ai chat', 'chat', 'ask medistory', 'chatbot'],
    description: 'Ask Medistory AI answers questions using only your uploaded medical reports, with sources.',
  },
  {
    id: 'my-documents', title: 'My Documents', roles: ['patient'], route: '/patient/documents',
    synonymsHi: ["मेरे डॉक्यूमेंट", "मेरा डॉक्यूमेंट", "डॉक्यूमेंट", "दस्तावेज़", "दस्तावेज", "मेरे दस्तावेज़", "मेरी रिपोर्ट", "मेरे दस्तावेज", "मेरी फ़ाइलें", "मेरी फाइलें", "mera document", "mere documents", "dastavez"], synonymsTe: ["నా డాక్యుమెంట్", "నా డాక్యుమెంట్లు", "డాక్యుమెంట్", "డాక్యుమెంట్లు", "పత్రాలు", "నా పత్రాలు", "నా రిపోర్టులు", "naa document"],
    titles: { 'hi-IN': "My Documents", 'te-IN': "My Documents" }, descriptions: { 'hi-IN': "My Documents आपकी अपलोड की गई हर रिपोर्ट दिखाता है, जिसमें खोज और साल व अस्पताल फ़िल्टर हैं।", 'te-IN': "My Documents మీరు అప్‌లోడ్ చేసిన ప్రతి రిపోర్టును చూపిస్తుంది, శోధన మరియు సంవత్సరం, ఆసుపత్రి ఫిల్టర్లతో." },
    selectors: ['[data-testid="documents-search"]', 'main'],
    synonyms: ['my documents', 'documents', 'document list', 'my reports', 'uploaded documents', 'files'],
    description: 'My Documents lists every report you uploaded, with search and year and hospital filters.',
  },
  {
    id: 'upload-report', title: 'Upload Report', roles: ['patient'], route: '/patient/documents?upload=1',
    synonymsHi: ["रिपोर्ट अपलोड", "अपलोड", "रिपोर्ट अपलोड करें", "नुस्खा अपलोड", "दस्तावेज़ अपलोड", "report upload karo", "upload karo"], synonymsTe: ["రిపోర్ట్ అప్‌లోడ్", "అప్‌లోడ్", "రిపోర్ట్ అప్‌లోడ్ చేయండి", "ప్రిస్క్రిప్షన్ అప్‌లోడ్", "upload chey", "upload cheyyi"],
    titles: { 'hi-IN': "Upload Report", 'te-IN': "Upload Report" }, descriptions: { 'hi-IN': "My Documents में Upload Report से आप नुस्खा या लैब रिपोर्ट PDF या फ़ोटो के रूप में जोड़ सकते हैं।", 'te-IN': "My Documentsలోని Upload Report ద్వారా మీరు ప్రిస్క్రిప్షన్ లేదా ల్యాబ్ రిపోర్టును PDF లేదా ఫోటోగా జోడించవచ్చు." },
    selectors: ['[data-testid="documents-upload-open"]', '[data-testid="upload-report-drawer"]', '[data-testid="report-capture-bar"]'],
    synonyms: ['upload', 'upload report', 'upload a report', 'upload prescription', 'upload document', 'add report', 'upload pdf'],
    description: 'Upload Report in My Documents lets you add a prescription or lab report as a PDF or photo.',
  },
  {
    id: 'camera-scan', title: 'Camera scan', roles: ['patient', 'doctor'],
    synonymsHi: ["कैमरा स्कैन", "कैमरा", "फोटो लें", "नुस्खा स्कैन", "camera se scan"], synonymsTe: ["కెమెరా స్కాన్", "కెమెరా", "ఫోటో తీయండి", "ప్రిస్క్రిప్షన్ స్కాన్"],
    titles: { 'hi-IN': "कैमरा स्कैन", 'te-IN': "కెమెరా స్కాన్" }, descriptions: { 'hi-IN': "कैमरा स्कैन से आप नुस्खे या रिपोर्ट की फ़ोटो लेकर उसे अपलोड और पढ़वा सकते हैं।", 'te-IN': "కెమెరా స్కాన్ ద్వారా మీరు ప్రిస్క్రిప్షన్ లేదా రిపోర్టు ఫోటో తీసి అప్‌లోడ్ చేయవచ్చు." },
    route: (ctx) => (ctx.role === 'doctor' ? '/doctor/upload' : ctx.role === 'patient' ? '/patient/documents?upload=1' : null),
    selectors: ['[data-testid="report-capture-bar"]', 'button[aria-label*="camera" i]'],
    synonyms: ['camera scan', 'scan prescription', 'camera capture', 'scan report', 'photo upload'],
    description: 'Camera scan lets you photograph a prescription or report so it can be uploaded and read.',
  },
  {
    id: 'documents-search', title: 'Search documents', roles: ['patient'], route: '/patient/documents',
    synonymsHi: ["दस्तावेज़ खोजें", "डॉक्यूमेंट सर्च"], synonymsTe: ["పత్రాలను వెతకండి", "డాక్యుమెంట్ సెర్చ్"],
    titles: { 'hi-IN': "Search documents", 'te-IN': "Search documents" }, descriptions: { 'hi-IN': "Search documents फ़ाइल नाम या विवरण से My Documents को फ़िल्टर करता है।", 'te-IN': "Search documents ఫైల్ పేరు లేదా వివరాల ఆధారంగా My Documentsను ఫిల్టర్ చేస్తుంది." },
    selectors: ['[data-testid="documents-search"]'],
    synonyms: ['search documents', 'document search', 'find document'],
    description: 'Search documents filters My Documents by file name or details.',
  },
  {
    id: 'medistory-id', title: 'MedistoryID QR', roles: ['patient'], route: '/patient/medistory-id',
    synonymsHi: ["मेडिस्टोरी आईडी", "मेडिस्टोरी आईडी क्यूआर", "क्यूआर", "क्यू आर कोड", "पासपोर्ट", "मेरा क्यूआर", "qr dikhao"], synonymsTe: ["మెడిస్టోరీ ఐడీ", "మెడిస్టోరీ ఐడి", "క్యూఆర్", "క్యూఆర్ కోడ్", "పాస్‌పోర్ట్", "నా క్యూఆర్"],
    titles: { 'hi-IN': "MedistoryID QR", 'te-IN': "MedistoryID QR" }, descriptions: { 'hi-IN': "MedistoryID आपका QR कोड दिखाता है, जिसे डॉक्टर स्कैन करके आपके रिकॉर्ड की अनुमति माँग सकते हैं।", 'te-IN': "MedistoryID మీ QR కోడ్‌ను చూపిస్తుంది, దాన్ని వైద్యుడు స్కాన్ చేసి మీ రికార్డులకు అనుమతి అడగవచ్చు." },
    selectors: ['[data-testid="medistory-id-summary"]', 'main'],
    synonyms: ['medistory id', 'medistoryid', 'qr', 'qr code', 'passport', 'passport qr', 'emergency passport', 'my qr', 'share qr'],
    description: "MedistoryID shows your QR code, which a doctor can scan to request access to your records.",
  },
  {
    id: 'copy-id-link', title: 'Copy ID Link', roles: ['patient'], route: '/patient/medistory-id',
    synonymsHi: ["आईडी लिंक कॉपी", "लिंक कॉपी", "क्यूआर डाउनलोड"], synonymsTe: ["ఐడీ లింక్ కాపీ", "లింక్ కాపీ", "క్యూఆర్ డౌన్‌లోడ్"],
    titles: { 'hi-IN': "Copy ID Link", 'te-IN': "Copy ID Link" }, descriptions: { 'hi-IN': "Copy ID Link आपका MedistoryID लिंक कॉपी करता है, और Download QR से QR इमेज सेव होती है।", 'te-IN': "Copy ID Link మీ MedistoryID లింక్‌ను కాపీ చేస్తుంది, Download QR తో QR చిత్రం సేవ్ అవుతుంది." },
    selectors: [], textMatch: ['copy id link'],
    synonyms: ['copy id link', 'copy link', 'download qr'],
    description: 'Copy ID Link copies your MedistoryID link, and Download QR saves the QR image.',
  },
  {
    id: 'doctor-access', title: 'Doctor Access', roles: ['patient'], route: '/patient/access',
    synonymsHi: ["डॉक्टर एक्सेस", "डॉक्टर पहुंच", "अनुमति", "साझा करना", "एक्सेस", "किसको मेरा रिकॉर्ड दिखता है"], synonymsTe: ["డాక్టర్ యాక్సెస్", "వైద్యుల యాక్సెస్", "అనుమతి", "యాక్సెస్", "షేరింగ్"],
    titles: { 'hi-IN': "Doctor Access", 'te-IN': "Doctor Access" }, descriptions: { 'hi-IN': "Doctor Access से आप किसी डॉक्टर की आपके रिकॉर्ड तक पहुँच दे, मंज़ूर या रद्द कर सकते हैं।", 'te-IN': "Doctor Access ద్వారా మీరు వైద్యుడికి మీ రికార్డుల యాక్సెస్ ఇవ్వవచ్చు, ఆమోదించవచ్చు లేదా రద్దు చేయవచ్చు." },
    selectors: ['main form', 'main'],
    synonyms: ['doctor access', 'access', 'consent', 'sharing', 'grant access', 'permissions', 'who can see my records', 'revoke access'],
    description: "Doctor Access lets you grant, approve, or revoke a doctor's access to your records.",
  },
  {
    id: 'profile', title: 'Profile', roles: ['patient'], route: '/patient/profile',
    synonymsHi: ["प्रोफ़ाइल", "प्रोफाइल", "मेरी प्रोफ़ाइल", "खाता", "लिंग", "meri profile"], synonymsTe: ["ప్రొఫైల్", "నా ప్రొఫైల్", "ఖాతా", "లింగం"],
    titles: { 'hi-IN': "Profile", 'te-IN': "Profile" }, descriptions: { 'hi-IN': "Profile में आपकी निजी जानकारी दिखती है, जिसमें वह लिंग भी है जो आपका 3D शरीर मॉडल तय करता है।", 'te-IN': "Profileలో మీ వ్యక్తిగత వివరాలు కనిపిస్తాయి, మీ 3D శరీర మోడల్‌ను నిర్ణయించే లింగంతో సహా." },
    selectors: ['main'],
    synonyms: ['profile', 'my profile', 'account', 'personal details', 'gender', 'edit profile'],
    description: 'Profile shows your personal details, including the gender that sets your 3D body model.',
  },
  {
    id: 'date-picker', title: 'Date of Birth date picker', roles: ['patient'], route: '/patient/profile',
    synonymsHi: ["डेट पिकर", "जन्म तिथि", "जन्मतिथि", "तारीख चुनें"], synonymsTe: ["డేట్ పికర్", "పుట్టిన తేదీ", "తేదీ ఎంచుకోండి"],
    titles: { 'hi-IN': "जन्म तिथि डेट पिकर", 'te-IN': "పుట్టిన తేదీ డేట్ పికర్" }, descriptions: { 'hi-IN': "Profile पर जन्म तिथि डेट पिकर से आप कैलेंडर से कोई पिछली तारीख चुन सकते हैं।", 'te-IN': "Profileలోని పుట్టిన తేదీ డేట్ పికర్ ద్వారా మీరు క్యాలెండర్ నుండి గత తేదీని ఎంచుకోవచ్చు." },
    selectors: ['[aria-label="Date of birth"]', 'button[aria-haspopup="dialog"]'],
    synonyms: ['date picker', 'date of birth', 'dob', 'birthday', 'calendar picker', 'birth date'],
    description: 'The Date of Birth date picker on Profile lets you choose a past date from a calendar.',
  },

  // ---------- Doctor ----------
  {
    id: 'doctor-dashboard', title: 'Doctor Dashboard', roles: ['doctor'], route: '/doctor',
    synonymsHi: ["डैशबोर्ड", "डॉक्टर डैशबोर्ड"], synonymsTe: ["డాష్‌బోర్డ్", "డాక్టర్ డాష్‌బోర్డ్"],
    titles: { 'hi-IN': "Doctor Dashboard", 'te-IN': "Doctor Dashboard" }, descriptions: { 'hi-IN': "Doctor Dashboard से आप मरीज़ का MedistoryID QR स्कैन कर सकते हैं या उनका ID डालकर इतिहास खोल सकते हैं।", 'te-IN': "Doctor Dashboard నుండి మీరు రోగి MedistoryID QR స్కాన్ చేయవచ్చు లేదా వారి ID నమోదు చేసి చరిత్ర తెరవవచ్చు." },
    selectors: ['[data-testid="doctor-qr-hub"]', 'main'],
    synonyms: ['dashboard', 'doctor dashboard', 'home page', 'medistoryid instant access'],
    description: "The Doctor Dashboard lets you scan a patient's MedistoryID QR or enter their ID to open their history.",
  },
  {
    id: 'doctor-qr-scanner', title: "Scan Patient's MedistoryID QR", roles: ['doctor'], route: '/doctor',
    synonymsHi: ["क्यूआर स्कैनर", "क्यूआर स्कैन", "स्कैनर", "मरीज़ का क्यूआर", "qr scan karo"], synonymsTe: ["క్యూఆర్ స్కానర్", "క్యూఆర్ స్కాన్", "స్కానర్", "రోగి క్యూఆర్"],
    titles: { 'hi-IN': "Scan Patient's MedistoryID QR", 'te-IN': "Scan Patient's MedistoryID QR" }, descriptions: { 'hi-IN': "Scan Patient's MedistoryID QR स्कैनर खोलता है, जहाँ आप कैमरा, QR इमेज या टाइप किया ID इस्तेमाल कर सकते हैं।", 'te-IN': "Scan Patient's MedistoryID QR స్కానర్‌ను తెరుస్తుంది, అక్కడ మీరు కెమెరా, QR చిత్రం లేదా టైప్ చేసిన ID వాడవచ్చు." },
    selectors: ['[data-testid="doctor-scan-qr-btn"]'],
    synonyms: ['scan qr', 'qr scanner', 'scan patient', 'scan medistoryid', 'scan patient qr', 'scanner', 'qr code scanner', 'qr'],
    description: "Scan Patient's MedistoryID QR opens the scanner, where you can use the camera, upload a QR image, or type the ID.",
  },
  {
    id: 'doctor-enter-id', title: 'Enter MedistoryID', roles: ['doctor'], route: '/doctor',
    synonymsHi: ["मेडिस्टोरी आईडी डालें", "मरीज़ आईडी डालें", "पेशेंट कोड"], synonymsTe: ["మెడిస్టోరీ ఐడీ నమోదు", "రోగి ఐడీ నమోదు", "పేషెంట్ కోడ్"],
    titles: { 'hi-IN': "Enter MedistoryID", 'te-IN': "Enter MedistoryID" }, descriptions: { 'hi-IN': "MedistoryID फ़ील्ड में आप मरीज़ का ID, QR लिंक या कोड टाइप करके उनका इतिहास खोल सकते हैं।", 'te-IN': "MedistoryID ఫీల్డ్‌లో రోగి ID, QR లింక్ లేదా కోడ్ టైప్ చేసి వారి చరిత్ర తెరవవచ్చు." },
    selectors: ['[aria-label="MedistoryID or patient code"]'],
    synonyms: ['enter medistoryid', 'enter patient id', 'patient code', 'type medistoryid', 'enter id'],
    description: "The MedistoryID field lets you type a patient's ID, QR link, or code to open their history.",
  },
  {
    id: 'doctor-history', title: 'History', roles: ['doctor'], route: '/doctor/history',
    synonymsHi: ["इतिहास", "हिस्ट्री", "मरीज़ों का इतिहास", "मरीज़", "रोगी सूची"], synonymsTe: ["చరిత్ర", "హిస్టరీ", "రోగుల చరిత్ర", "రోగులు", "రోగుల జాబితా"],
    titles: { 'hi-IN': "History", 'te-IN': "History" }, descriptions: { 'hi-IN': "History में वे मरीज़ दिखते हैं जिन्होंने आपके साथ रिकॉर्ड साझा किए, और खोज से आप किसी मरीज़ का चार्ट खोल सकते हैं।", 'te-IN': "Historyలో మీతో రికార్డులు పంచుకున్న రోగులు కనిపిస్తారు, శోధనతో మీరు ఒక రోగి చార్ట్ తెరవవచ్చు." },
    selectors: ['[aria-label="Search patient history"]', 'main'],
    synonyms: ['history', 'doctor history', 'patient history', 'patients', 'patient directory'],
    description: "History lists the patients who shared records with you, with search to open a patient's chart.",
  },
  {
    id: 'doctor-upload', title: 'Upload & Review', roles: ['doctor'], route: '/doctor/upload',
    synonymsHi: ["अपलोड", "अपलोड और समीक्षा", "रिपोर्ट अपलोड"], synonymsTe: ["అప్‌లోడ్", "అప్‌లోడ్ మరియు సమీక్ష", "రిపోర్ట్ అప్‌లోడ్"],
    titles: { 'hi-IN': "Upload & Review", 'te-IN': "Upload & Review" }, descriptions: { 'hi-IN': "Upload & Review से आप मरीज़ की रिपोर्ट अपलोड करके निकाले गए विवरण की समीक्षा कर सकते हैं।", 'te-IN': "Upload & Review ద్వారా మీరు రోగి రిపోర్టులను అప్‌లోడ్ చేసి తీసిన వివరాలను సమీక్షించవచ్చు." },
    selectors: ['[data-testid="report-capture-bar"]', 'main'],
    synonyms: ['upload', 'upload and review', 'upload review', 'review queue', 'upload report', 'upload document'],
    description: "Upload & Review lets you upload a patient's reports and review the extracted details.",
  },
  {
    id: 'doctor-brief', title: '20-second brief', roles: ['doctor'],
    synonymsHi: ["20 सेकंड ब्रीफ", "बीस सेकंड ब्रीफ", "ब्रीफ", "सारांश"], synonymsTe: ["20 సెకన్ల బ్రీఫ్", "ఇరవై సెకన్ల బ్రీఫ్", "బ్రీఫ్", "సారాంశం"],
    titles: { 'hi-IN': "20-second brief", 'te-IN': "20-second brief" }, descriptions: { 'hi-IN': "20-second brief खुले हुए मरीज़ के संग्रहीत रिकॉर्ड का छोटा बोला गया सार चलाता है।", 'te-IN': "20-second brief తెరిచిన రోగి నిల్వ చేసిన రికార్డుల చిన్న వాయిస్ సారాంశాన్ని ప్లే చేస్తుంది." },
    route: (ctx) => doctorChartRoute(ctx, 'overview'),
    selectors: ['[data-testid="twenty-second-brief"]', '[data-testid="brief-player"]'],
    synonyms: ['20 second brief', 'twenty second brief', 'brief', 'handoff', 'patient brief'],
    description: "The 20-second brief plays a short spoken summary of the open patient's stored records.",
  },

  // ---------- Admin ----------
  {
    id: 'admin-dashboard', title: 'Admin Dashboard', roles: ['admin'], route: '/admin',
    synonymsHi: ["डैशबोर्ड", "एडमिन डैशबोर्ड", "सिस्टम मेट्रिक्स"], synonymsTe: ["డాష్‌బోర్డ్", "అడ్మిన్ డాష్‌బోర్డ్", "సిస్టమ్ మెట్రిక్స్"],
    titles: { 'hi-IN': "Admin Dashboard", 'te-IN': "Admin Dashboard" }, descriptions: { 'hi-IN': "Admin Dashboard बिना किसी क्लिनिकल रिकॉर्ड पहुँच के सिस्टम मेट्रिक्स दिखाता है।", 'te-IN': "Admin Dashboard ఎలాంటి క్లినికల్ రికార్డు యాక్సెస్ లేకుండా సిస్టమ్ మెట్రిక్స్ చూపిస్తుంది." },
    selectors: ['[aria-label="System metrics"]', 'main'],
    synonyms: ['dashboard', 'admin dashboard', 'admin', 'system metrics'],
    description: 'The Admin Dashboard shows system metrics without any clinical record access.',
  },
  {
    id: 'admin-doctors', title: 'Doctors', roles: ['admin'], route: '/admin/doctors', selectors: ['main'],
    synonymsHi: ["डॉक्टर", "डॉक्टर प्रबंधित करें", "डॉक्टर आमंत्रित करें"], synonymsTe: ["వైద్యులు", "వైద్యుల నిర్వహణ", "వైద్యుడిని ఆహ్వానించండి"],
    titles: { 'hi-IN': "Doctors", 'te-IN': "Doctors" }, descriptions: { 'hi-IN': "Doctors से एडमिन डॉक्टर खाते आमंत्रित और प्रबंधित कर सकता है।", 'te-IN': "Doctors ద్వారా అడ్మిన్ వైద్యుల ఖాతాలను ఆహ్వానించి నిర్వహించవచ్చు." },
    synonyms: ['doctors', 'manage doctors', 'invite doctor', 'doctor list'],
    description: 'Doctors lets an admin invite and manage doctor accounts.',
  },
  {
    id: 'admin-patients', title: 'Patients', roles: ['admin'], route: '/admin/patients', selectors: ['main'],
    synonymsHi: ["मरीज़", "रोगी", "मरीज़ प्रबंधित करें"], synonymsTe: ["రోగులు", "రోగుల నిర్వహణ"],
    titles: { 'hi-IN': "Patients", 'te-IN': "Patients" }, descriptions: { 'hi-IN': "Patients से एडमिन मरीज़ खाते प्रबंधित कर सकता है।", 'te-IN': "Patients ద్వారా అడ్మిన్ రోగుల ఖాతాలను నిర్వహించవచ్చు." },
    synonyms: ['patients', 'manage patients', 'create patient', 'patient accounts'],
    description: 'Patients lets an admin manage patient accounts.',
  },
  {
    id: 'admin-access', title: 'Access Control', roles: ['admin'], route: '/admin/access', selectors: ['main'],
    synonymsHi: ["एक्सेस कंट्रोल", "क्लिनिशियन असाइन"], synonymsTe: ["యాక్సెస్ కంట్రోల్", "క్లినీషియన్ కేటాయించండి"],
    titles: { 'hi-IN': "Access Control", 'te-IN': "Access Control" }, descriptions: { 'hi-IN': "Access Control से एडमिन मरीज़ों को क्लिनिशियन असाइन कर सकता है।", 'te-IN': "Access Control ద్వారా అడ్మిన్ రోగులకు క్లినీషియన్లను కేటాయించవచ్చు." },
    synonyms: ['access control', 'assign clinician', 'access'],
    description: 'Access Control lets an admin assign clinicians to patients.',
  },
  {
    id: 'admin-audit', title: 'Audit Logs', roles: ['admin'], route: '/admin/audit',
    synonymsHi: ["ऑडिट लॉग", "ऑडिट", "लॉग"], synonymsTe: ["ఆడిట్ లాగ్‌లు", "ఆడిట్", "లాగ్‌లు"],
    titles: { 'hi-IN': "Audit Logs", 'te-IN': "Audit Logs" }, descriptions: { 'hi-IN': "Audit Logs दर्ज खाता और रिकॉर्ड गतिविधियाँ दिखाता है, खोज और तारीख फ़िल्टर के साथ।", 'te-IN': "Audit Logs నమోదైన ఖాతా మరియు రికార్డు చర్యలను శోధన, తేదీ ఫిల్టర్లతో చూపిస్తుంది." },
    selectors: ['[aria-label="Search audit logs"]', 'main'],
    synonyms: ['audit logs', 'audit', 'logs', 'activity log'],
    description: 'Audit Logs lists recorded account and record actions, with search and date filters.',
  },

  // ---------- Shared shell ----------
  {
    id: 'theme-toggle', title: 'Theme toggle', roles: null, route: (ctx) => ctx.pathname || '/',
    synonymsHi: ["थीम टॉगल", "थीम बटन", "डार्क मोड बटन", "लाइट मोड बटन", "थीम"], synonymsTe: ["థీమ్ టోగుల్", "థీమ్ బటన్", "డార్క్ మోడ్ బటన్", "లైట్ మోడ్ బటన్", "థీమ్"],
    titles: { 'hi-IN': "Theme toggle", 'te-IN': "Theme toggle" }, descriptions: { 'hi-IN': "हेडर का थीम टॉगल हल्की और नाइट थीम के बीच बदलता है।", 'te-IN': "హెడర్‌లోని థీమ్ టోగుల్ లైట్ మరియు నైట్ థీమ్‌ల మధ్య మారుస్తుంది." },
    selectors: ['.theme-toggle-btn', 'button[aria-label*="theme" i]'],
    synonyms: ['theme toggle', 'theme button', 'dark mode button', 'light mode button', 'night mode button'],
    description: 'The theme toggle in the header switches between the light parchment and night ultramarine themes.',
  },
  {
    id: 'sign-out', title: 'Sign out', roles: null, route: (ctx) => ctx.pathname || '/',
    synonymsHi: ["साइन आउट बटन", "लॉग आउट बटन", "साइन आउट", "लॉग आउट"], synonymsTe: ["సైన్ అవుట్ బటన్", "లాగ్ అవుట్ బటన్", "సైన్ అవుట్", "లాగ్ అవుట్"],
    titles: { 'hi-IN': "Sign out", 'te-IN': "Sign out" }, descriptions: { 'hi-IN': "Sign out आपका सत्र समाप्त करके साइन-इन पेज पर लौटाता है।", 'te-IN': "Sign out మీ సెషన్‌ను ముగించి సైన్-ఇన్ పేజీకి తిరిగి తీసుకెళ్తుంది." },
    selectors: ['button[data-cursor="Sign out"]'],
    synonyms: ['sign out button', 'log out button', 'logout button'],
    description: 'Sign out ends your session and returns you to the sign-in page.',
  },
  {
    id: 'voice-assistant', title: 'Voice assistant', roles: null, route: (ctx) => ctx.pathname || '/',
    synonymsHi: ["वॉइस असिस्टेंट", "आवाज़ सहायक", "माइक्रोफ़ोन", "माइक बटन"], synonymsTe: ["వాయిస్ అసిస్టెంట్", "మైక్రోఫోన్", "మైక్ బటన్"],
    titles: { 'hi-IN': "Voice assistant", 'te-IN': "Voice assistant" }, descriptions: { 'hi-IN': "वॉइस असिस्टेंट बटन से आप बोलकर या टाइप करके Medistory में चीज़ें ढूँढ सकते हैं।", 'te-IN': "వాయిస్ అసిస్టెంట్ బటన్ ద్వారా మీరు మాట్లాడి లేదా టైప్ చేసి Medistoryలో విషయాలను కనుగొనవచ్చు." },
    selectors: ['[data-testid="voice-trigger-btn"]', '[data-testid="voice-mic-btn"]'],
    synonyms: ['voice assistant', 'voice button', 'microphone', 'mic button', 'voice search'],
    description: 'The voice assistant button lets you speak or type a question to find things in Medistory.',
  },
  {
    id: 'sign-in', title: 'Sign In', roles: null, route: '/signin',
    synonymsHi: ["साइन इन पेज", "लॉगिन पेज"], synonymsTe: ["సైన్ ఇన్ పేజీ", "లాగిన్ పేజీ"],
    titles: { 'hi-IN': "Sign In", 'te-IN': "Sign In" }, descriptions: { 'hi-IN': "Sign In पेज से मरीज़, डॉक्टर और एडमिन अपने वर्कस्पेस में साइन इन करते हैं।", 'te-IN': "Sign In పేజీ ద్వారా రోగులు, వైద్యులు మరియు అడ్మిన్లు తమ వర్క్‌స్పేస్‌లోకి సైన్ ఇన్ చేస్తారు." },
    selectors: ['[data-testid="auth-form-heading"]', 'form'],
    synonyms: ['sign in page', 'login page'],
    description: 'The Sign In page lets patients, doctors, and admins sign in to their workspace.',
  },
]

export function normalizeUiQuery(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[?!.,।]+/g, ' ')
    .replace(/['’]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const ML_UI_TRIGGERS = [
  // Hindi (Devanagari)
  'कहाँ', 'कहां', 'किधर', 'दिखाओ', 'दिखाइए', 'दिखाना', 'खोलो', 'खोलिए', 'खोलें', 'क्या है', 'क्या होता है',
  'बताओ', 'बताइए', 'ढूंढो', 'ढूँढो', 'ढूंढिए', 'ले चलो', 'जाओ',
  // Hinglish
  'kidhar', 'kahan', 'kahaan', 'dikhao', 'dikhaiye', 'kholo', 'khol do', 'kya hai', 'batao', 'dhundo', 'dhoondo', 'le chalo',
  // Telugu script
  'ఎక్కడ', 'చూపించు', 'చూపించండి', 'చూపు', 'తెరువు', 'తెరవండి', 'ఓపెన్', 'ఏమిటి', 'ఏంటి', 'చెప్పు', 'చెప్పండి',
  'వెతుకు', 'తీసుకెళ్ళు', 'తీసుకువెళ్ళు',
  // Tenglish
  'ekkada', 'ekada', 'chupinchu', 'chupiyyi', 'chupandi', 'teruvu', 'teravandi', 'emiti', 'enti', 'cheppu', 'cheppandi',
  'open chey', 'open cheyyi', 'open cheyyandi', 'vetuku',
]

function hasMlTrigger(normalized) {
  return ML_UI_TRIGGERS.some((trigger) => normalized.includes(trigger))
}

export function isUiLookupQuestion(text) {
  const normalized = normalizeUiQuery(text)
  return UI_QUESTION_PREFIX.test(normalized) || hasMlTrigger(normalized)
}

/** Detects Hindi or Telugu from script; returns null for romanized/English text. */
export function detectVoiceLanguage(text) {
  const raw = String(text || '')
  if (/[\u0900-\u097F]/.test(raw)) return 'hi-IN'
  if (/[\u0C00-\u0C7F]/.test(raw)) return 'te-IN'
  return null
}

export function resolveVoiceLanguage(text, selected = 'en-IN') {
  return detectVoiceLanguage(text) || selected || 'en-IN'
}

const ML_FILLER = [
  ...ML_UI_TRIGGERS,
  'मेरा', 'मेरी', 'मेरे', 'मुझे', 'है', 'हैं', 'का', 'की', 'के', 'को', 'में', 'पर', 'वाला', 'वाली', 'कृपया', 'जरा', 'ज़रा',
  'और', 'यह', 'वह', 'पेज', 'बटन',
  'mera', 'meri', 'mere', 'mujhe', 'hai', 'hain', 'ka', 'ki', 'ke', 'ko', 'mein', 'karo', 'kar do', 'please',
  'నా', 'నాకు', 'ఉంది', 'ఉన్నాయి', 'యొక్క', 'లో', 'దయచేసి', 'మరియు', 'ఇది', 'అది', 'పేజీ', 'బటన్',
  'naa', 'na', 'naku', 'undi', 'unnayi', 'lo', 'chey', 'cheyyi', 'cheyyandi',
].sort((a, b) => b.length - a.length)

function stripMlWords(text) {
  let out = ` ${text} `
  for (const word of ML_FILLER) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'g'), ' ')
  }
  return out.replace(/\s+/g, ' ').trim()
}

function contentTokens(text) {
  return normalizeUiQuery(text)
    .split(' ')
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t))
}

function phraseIn(haystack, phrase) {
  if (!phrase) return false
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\p{L}\p{N}\p{M}])${escaped}([^\p{L}\p{N}\p{M}]|$)`, 'u').test(haystack)
}

function resolveRoute(entry, ctx) {
  return typeof entry.route === 'function' ? entry.route(ctx) : entry.route
}

function roleAllows(entry, role) {
  if (!entry.roles) return true
  return entry.roles.includes(role)
}

/** Scores catalog entries for a query. Returns the best match or null. */
export function findCatalogMatch(query, { role = null, pathname = '/' } = {}) {
  const normalized = normalizeUiQuery(query)
  if (!normalized) return null
  const uiQuestion = isUiLookupQuestion(normalized)
  const stripped = stripMlWords(
    normalized.replace(UI_QUESTION_PREFIX, '').replace(/^(?:the|my|a)\s+/, '').trim()
  )
  const tokens = contentTokens(stripped || normalized)
  const ctx = { role, pathname }
  let best = null

  for (const entry of UI_VOICE_CATALOG) {
    if (!roleAllows(entry, role)) continue
    const route = resolveRoute(entry, ctx)
    let score = 0
    for (const synonym of [...entry.synonyms, ...(entry.synonymsHi || []), ...(entry.synonymsTe || [])]) {
      const syn = normalizeUiQuery(synonym)
      if (!syn) continue
      if (stripped === syn || normalized === syn) score = Math.max(score, 100 + syn.length)
      else if (phraseIn(stripped, syn) || phraseIn(normalized, syn)) score = Math.max(score, 60 + syn.length)
    }
    if (!score && tokens.length) {
      const synTokens = new Set(
        [...entry.synonyms, ...(entry.synonymsHi || []), ...(entry.synonymsTe || [])].flatMap((s) => contentTokens(s))
      )
      const hits = tokens.filter((t) => synTokens.has(t)).length
      if (hits && hits === tokens.length) score = 40 + hits * 5
      else if (hits && uiQuestion && hits / tokens.length >= 0.5) score = 25 + hits * 4
    }
    if (!score) continue
    if (!route) score -= 5
    if (!best || score > best.score) best = { entry, score, route }
  }

  if (!best) return null
  // Without a UI-style question ("where is", "show me"...), only a bare feature name
  // that exactly equals a synonym ("lab trends") counts, so clinical questions stay clinical.
  if (!uiQuestion && best.score < 100) return null
  if (best.score < 40 && !uiQuestion) return null
  if (best.score < 25) return null
  return best
}

function elementLabel(el) {
  const aria = el.getAttribute?.('aria-label') || ''
  const voice = el.getAttribute?.('data-voice-target') || ''
  const title = el.getAttribute?.('title') || ''
  const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim()
  return { aria, voice, title, text }
}

function isVisible(el) {
  if (!el || el.closest?.('[data-voice-panel="true"]')) return false
  const rect = el.getBoundingClientRect?.()
  if (rect && rect.width === 0 && rect.height === 0) return false
  if (typeof window !== 'undefined' && window.getComputedStyle) {
    const style = window.getComputedStyle(el)
    if (style.display === 'none' || style.visibility === 'hidden') return false
  }
  return true
}

/** Scans live controls on the current page for a label matching the query. */
export function findLiveDomMatch(query, root) {
  const scope = root || (typeof document !== 'undefined' ? document : null)
  if (!scope?.querySelectorAll) return null
  const normalized = normalizeUiQuery(query)
  const stripped = normalized
    .replace(UI_QUESTION_PREFIX, '')
    .replace(/^(?:the|my|a)\s+/, '')
    .replace(/\s+(?:button|tab|link|option)$/, '')
    .trim()
  const tokens = contentTokens(stripped)
  if (!stripped || stripped.length < 3) return null
  const nodes = Array.from(
    scope.querySelectorAll('button, a, [role="button"], [data-voice-target], [aria-label], select')
  )
  let best = null
  for (const el of nodes) {
    if (!isVisible(el)) continue
    const labels = elementLabel(el)
    const candidates = [labels.voice, labels.aria, labels.text, labels.title]
      .map((v) => normalizeUiQuery(v))
      .filter((v) => v && v.length <= 80)
    let score = 0
    for (const label of candidates) {
      if (label === stripped) score = Math.max(score, 90)
      else if (stripped.length >= 4 && phraseIn(label, stripped)) score = Math.max(score, 55)
      else if (tokens.length) {
        const labelTokens = new Set(contentTokens(label))
        const hits = tokens.filter((t) => labelTokens.has(t)).length
        if (hits && hits === tokens.length) score = Math.max(score, 35 + hits * 4)
      }
    }
    if (score && (!best || score > best.score)) {
      const label = labels.voice || labels.aria || labels.text || labels.title
      best = { element: el, score, label: String(label || '').replace(/\s+/g, ' ').trim().slice(0, 60) }
    }
  }
  return best
}

/** Finds the element for a catalog entry on the current page. */
export function findCatalogElement(entry, root) {
  const scope = root || (typeof document !== 'undefined' ? document : null)
  if (!scope?.querySelectorAll || !entry) return null
  for (const selector of entry.selectors || []) {
    try {
      const found = Array.from(scope.querySelectorAll(selector)).find((el) => isVisible(el))
      if (found) return found
    } catch {
      // Ignore invalid selectors.
    }
  }
  for (const phrase of entry.textMatch || []) {
    const hit = findLiveDomMatch(phrase, scope)
    if (hit) return hit.element
  }
  return null
}

export function briefUiAnswer(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  const parts = clean.split(/(?<=[.?!])\s+/).filter(Boolean)
  return parts.slice(0, 2).join(' ')
}


function localizedCatalogAnswer(entry, lang) {
  const title = entry.titles?.[lang] || entry.title
  const description = entry.descriptions?.[lang] || entry.description
  if (lang === 'hi-IN') return `यह रहा ${title}। ${description}`
  if (lang === 'te-IN') return `ఇదిగో ${title}. ${description}`
  return `Here is ${entry.title}. ${entry.description}`
}

function localizedChartAnswer(entry, lang) {
  const title = entry.titles?.[lang] || entry.title
  if (lang === 'hi-IN') return `${title} मरीज़ के चार्ट के अंदर है। पहले History से कोई मरीज़ खोलें।`
  if (lang === 'te-IN') return `${title} రోగి చార్ట్ లోపల ఉంది. ముందుగా History నుండి ఒక రోగిని తెరవండి.`
  return `${entry.title} is inside a patient's chart. Open a patient from History first.`
}

function localizedDomAnswer(label, lang) {
  const name = label || ''
  if (lang === 'hi-IN') return `यह रहा "${name}", इस पेज का एक नियंत्रण।`
  if (lang === 'te-IN') return `ఇదిగో "${name}", ఈ పేజీలోని ఒక నియంత్రణ.`
  return `Here is "${name}", a control on this page.`
}

/**
 * Decides whether a voice query is about the app UI and returns the target.
 * Returns null when the query should stay a clinical record search.
 */
export function resolveUiVoiceRequest(query, { role = null, pathname = '/', root, language = 'en-IN' } = {}) {
  const lang = resolveVoiceLanguage(query, language)
  const normalized = normalizeUiQuery(query)
  if (!normalized) return null
  const uiQuestion = isUiLookupQuestion(normalized)
  // "what is my blood pressure" asks for a recorded value, not a UI location.
  const asksRecordedValue =
    /^what(?:s| is| are)? (?:my|the patients?) /.test(normalized) &&
    !/(button|page|tab|section|screen|dropdown|picker|toggle|qr|scanner|graph|chart|trends?)/.test(normalized)
  if (asksRecordedValue) return null
  const catalog = findCatalogMatch(query, { role, pathname })
  const live = findLiveDomMatch(query, root)

  if (live && live.score >= 90 && (!catalog || catalog.score < 100)) {
    return {
      kind: 'dom',
      element: live.element,
      title: live.label || 'that control',
      answer: briefUiAnswer(localizedDomAnswer(live.label, lang)),
      route: null,
    }
  }

  if (catalog) {
    const entry = catalog.entry
    if (!catalog.route) {
      if (role === 'doctor' && entry.roles?.includes('doctor')) {
        return {
          kind: 'catalog',
          entry,
          route: '/doctor/history',
          title: entry.title,
          answer: briefUiAnswer(localizedChartAnswer(entry, lang)),
        }
      }
      return null
    }
    return {
      kind: 'catalog',
      entry,
      route: catalog.route,
      title: entry.title,
      answer: briefUiAnswer(localizedCatalogAnswer(entry, lang)),
    }
  }

  if (live && uiQuestion && live.score >= 35) {
    return {
      kind: 'dom',
      element: live.element,
      title: live.label || 'that control',
      answer: briefUiAnswer(localizedDomAnswer(live.label, lang)),
      route: null,
    }
  }
  return null
}


const BODY_PARTS = [
  { key: 'hand', en: 'hand', hi: 'हाथ', te: 'చేయి', words: ['hand', 'hands', 'palm', 'हाथ', 'hath', 'haath', 'చేయి', 'చెయ్యి', 'అరచేయి', 'cheyi', 'cheyyi'] },
  { key: 'knee', en: 'knee', hi: 'घुटना', te: 'మోకాలు', words: ['knee', 'knees', 'घुटना', 'घुटने', 'ghutna', 'మోకాలు', 'మోకాళ్ళు', 'mokalu'] },
  { key: 'shoulder', en: 'shoulder', hi: 'कंधा', te: 'భుజం', words: ['shoulder', 'shoulders', 'कंधा', 'कंधे', 'భుజం', 'భుజాలు'] },
  { key: 'elbow', en: 'elbow', hi: 'कोहनी', te: 'మోచేయి', words: ['elbow', 'कोहनी', 'మోచేయి'] },
  { key: 'wrist', en: 'wrist', hi: 'कलाई', te: 'మణికట్టు', words: ['wrist', 'कलाई', 'మణికట్టు'] },
  { key: 'ankle', en: 'ankle', hi: 'टखना', te: 'చీలమండ', words: ['ankle', 'टखना', 'చీలమండ'] },
  { key: 'foot', en: 'foot', hi: 'पैर', te: 'పాదం', words: ['foot', 'feet', 'पैर', 'पाँव', 'पांव', 'పాదం', 'పాదాలు', 'కాలు'] },
  { key: 'leg', en: 'leg', hi: 'टांग', te: 'కాలు', words: ['leg', 'legs', 'टांग', 'टाँग', 'కాలు', 'కాళ్ళు'] },
  { key: 'arm', en: 'arm', hi: 'बाँह', te: 'చేయి', words: ['arm', 'arms', 'बाँह', 'बांह', 'भुजा'] },
  { key: 'hip', en: 'hip', hi: 'कूल्हा', te: 'తుంటి', words: ['hip', 'hips', 'कूल्हा', 'తుంటి'] },
  { key: 'spine', en: 'spine', hi: 'रीढ़', te: 'వెన్నెముక', words: ['spine', 'backbone', 'रीढ़', 'వెన్నెముక'] },
  { key: 'head', en: 'head', hi: 'सिर', te: 'తల', words: ['head', 'brain', 'सिर', 'दिमाग', 'తల', 'మెదడు'] },
  { key: 'heart', en: 'heart', hi: 'दिल', te: 'గుండె', words: ['heart', 'दिल', 'हृदय', 'గుండె'] },
  { key: 'lungs', en: 'lungs', hi: 'फेफड़े', te: 'ఊపిరితిత్తులు', words: ['lung', 'lungs', 'फेफड़े', 'फेफड़ा', 'ఊపిరితిత్తులు'] },
  { key: 'kidney', en: 'kidney', hi: 'किडनी', te: 'కిడ్నీ', words: ['kidney', 'kidneys', 'किडनी', 'गुर्दा', 'కిడ్నీ', 'మూత్రపిండాలు'] },
  { key: 'liver', en: 'liver', hi: 'लिवर', te: 'కాలేయం', words: ['liver', 'लिवर', 'जिगर', 'కాలేయం'] },
  { key: 'stomach', en: 'stomach', hi: 'पेट', te: 'కడుపు', words: ['stomach', 'abdomen', 'पेट', 'కడుపు'] },
  { key: 'chest', en: 'chest', hi: 'छाती', te: 'ఛాతీ', words: ['chest', 'छाती', 'ఛాతీ'] },
  { key: 'neck', en: 'neck', hi: 'गर्दन', te: 'మెడ', words: ['neck', 'गर्दन', 'మెడ'] },
  { key: 'eye', en: 'eye', hi: 'आँख', te: 'కన్ను', words: ['eye', 'eyes', 'आँख', 'आंख', 'కన్ను', 'కళ్ళు'] },
  { key: 'ear', en: 'ear', hi: 'कान', te: 'చెవి', words: ['ear', 'ears', 'कान', 'చెవి', 'చెవులు'] },
]

const LEFT_WORDS = ['left', 'बायां', 'बायाँ', 'बायें', 'बाएं', 'बाईं', 'बायीं', 'bayan', 'baayan', 'ఎడమ', 'edama']
const RIGHT_WORDS = ['right', 'दायां', 'दायाँ', 'दायें', 'दाएं', 'दाईं', 'dayan', 'daayan', 'కుడి', 'kudi']

function hasWord(text, word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}\\p{M}])${escaped}([^\\p{L}\\p{N}\\p{M}]|$)`, 'u').test(text)
}

/**
 * Detects a "where is / show" question about a body part, in English, Hindi, or Telugu.
 * Returns { part, side, label } or null. Clinical symptom questions ("left hand pain") stay clinical.
 */
export function detectBodyPartRequest(query, language = 'en-IN') {
  const normalized = normalizeUiQuery(query)
  if (!normalized) return null
  if (/\b(pain|hurts?|ache|injury|fracture|swelling)\b|दर्द|నొప్పి/.test(normalized)) return null
  const part = BODY_PARTS.find((item) => item.words.some((w) => hasWord(normalized, w)))
  if (!part) return null
  const locating = isUiLookupQuestion(normalized) || /\b(show|highlight)\b/.test(normalized)
  if (!locating) return null
  const side = LEFT_WORDS.some((w) => hasWord(normalized, w))
    ? 'left'
    : RIGHT_WORDS.some((w) => hasWord(normalized, w))
      ? 'right'
      : null
  const lang = resolveVoiceLanguage(query, language)
  const sideLabel =
    side === 'left'
      ? { 'en-IN': 'left ', 'hi-IN': 'बायां ', 'te-IN': 'ఎడమ ' }[lang]
      : side === 'right'
        ? { 'en-IN': 'right ', 'hi-IN': 'दायां ', 'te-IN': 'కుడి ' }[lang]
        : ''
  const name = lang === 'hi-IN' ? part.hi : lang === 'te-IN' ? part.te : part.en
  const label = `${sideLabel || ''}${name}`
  const answer =
    lang === 'hi-IN'
      ? `यह रहा 3D मॉडल पर ${label}। मैंने इसे My History में हाइलाइट किया है।`
      : lang === 'te-IN'
        ? `ఇదిగో 3D మోడల్‌పై ${label}. నేను దాన్ని My Historyలో హైలైట్ చేశాను.`
        : `Here is your ${label} on the 3D model. I highlighted it in My History.`
  return { part: part.key, side, label, englishName: `${side ? `${side} ` : ''}${part.en}`, answer, language: lang }
}

/**
 * Shortens a clinical voice reply for display and speech: drops raw source-id dumps
 * and keeps at most 2 sentences unless the user asked for details.
 */
export function briefVoiceReply(text, query = '') {
  let clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  clean = clean.replace(/\s*Sources:.*$/i, '').trim()
  clean = clean.replace(/\s*This is a stored-record lookup, not a diagnosis\.?/i, '').trim()
  if (/\b(detail|details|detailed|explain|elaborate|tell me more|everything)\b/i.test(String(query || ''))) {
    return clean
  }
  const parts = clean.split(/(?<=[.?!।])\s+/).filter(Boolean)
  let brief = parts.slice(0, 2).join(' ')
  if (brief.length > 260) brief = `${brief.slice(0, 260).replace(/\s+\S*$/, '')}…`
  return brief || clean
}
