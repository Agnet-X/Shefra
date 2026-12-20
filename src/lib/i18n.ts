import type { GameEventLog, Language, Team } from '../../shared/gameTypes.ts';

export const TRANSLATIONS = {
  ar: {
    brand: 'شفرة',
    brandAlt: 'Shefra',
    tagline: 'لعبة كلمات وتلميحات جماعية أونلاين بالفرق، بدون حسابات، بقوانين القنبلة والعاكس والحماية.',
    createRoom: 'أنشئ غرفة',
    joinRoom: 'ادخل غرفة',
    roomCode: 'كود الغرفة',
    roomCodePlaceholder: 'مثال: K7P4M',
    nickname: 'الاسم (النيك نيم)',
    nicknamePlaceholder: 'اكتب اسمك (2–16 حرفاً)',
    enterLobby: 'دخول الغرفة',
    creating: 'جارٍ إنشاء الغرفة…',
    joining: 'جارٍ الدخول…',
    back: 'رجوع',
    rules: 'القواعد',
    close: 'إغلاق',
    copyCode: 'نسخ الكود',
    copyLink: 'نسخ الرابط',
    copied: 'تم النسخ',
    leaveRoom: 'مغادرة',
    soundOn: 'الصوت مفعّل',
    soundOff: 'الصوت مكتوم',
    lightMode: 'وضع فاتح',
    darkMode: 'وضع داكن',
    switchLang: 'EN',
    redTeam: 'الفريق الأحمر',
    blueTeam: 'الفريق الأزرق',
    redShort: 'الأحمر',
    blueShort: 'الأزرق',
    spectators: 'المتفرجون',
    spymaster: 'القائد',
    guesser: 'مخمن',
    host: 'الهوست',
    disconnected: 'منقطع',
    you: 'أنت',
    makeLeader: 'اجعله قائداً',
    becomeLeader: 'كن قائداً',
    stepDownLeader: 'ترك القيادة',
    joinTeam: 'انضم',
    moveRed: 'أحمر',
    moveBlue: 'أزرق',
    moveSpec: 'متفرج',
    randomizeTeams: 'توزيع عشوائي للفرق',
    randomizeLeaders: 'قائدان عشوائياً',
    startGame: 'ابدأ اللعبة',
    newRound: 'جولة جديدة',
    settings: 'إعدادات الجولة',
    readOnlySettings: 'عرض فقط — الهوست يتحكم بالإعدادات',
    gameMode: 'وضع اللوحة',
    modeNormal: 'عادي 5×5 (25)',
    modeBig: 'كبير 7×6 (42)',
    turnTimer: 'مؤقت الدور',
    noTimer: 'بدون',
    seconds: 'ث',
    startingTeam: 'الفريق البادي',
    random: 'عشوائي',
    specialCards: 'الخصائص الخاصة',
    reflector: 'العاكس',
    bomb: 'القنبلة',
    shield: 'الحماية',
    wordPack: 'باقة الكلمات',
    customWordsPlaceholder: 'الصق الكلمات مفصولة بسطر جديد أو فاصلة…',
    customWordsCount: 'كلمة فريدة',
    needMoreWords: 'تحتاج على الأقل',
    waitingHost: 'في انتظار بدء الهوست للجولة…',
    needTwoLeaders: 'يلزم تعيين قائد واحد لكل فريق قبل البدء',
    guessersTip: 'يفضل وجود مخمن واحد على الأقل في كل فريق',
    editName: 'تعديل الاسم',
    save: 'حفظ',
    cancel: 'إلغاء',
    dragHint: 'اسحب اسمك أو اضغط للأزرار لتغيير مكانك بحرية',
    // Game screen
    cluePhaseRed: 'دور قائد الأحمر لإرسال تلميح',
    cluePhaseBlue: 'دور قائد الأزرق لإرسال تلميح',
    guessPhaseRed: 'دور الفريق الأحمر للتخمين',
    guessPhaseBlue: 'دور الفريق الأزرق للتخمين',
    yourTurnClue: 'دورك! اكتب تلميحاً من كلمة واحدة ورقماً',
    yourTurnGuess: 'دور فريقك! اضغط على كارت للتخمين',
    leaderViewNote: 'وضع القائد — الألوان السرية ظاهرة لك فقط',
    leaderNoGuess: 'القائد لا يخمن الكروت',
    submitClue: 'إرسال التلميح',
    cluePlaceholder: 'كلمة أو إيموجي (بدون مسافات)',
    clueNumber: 'الرقم',
    unlimited: '∞',
    keyboard: 'كيبورد وإيموجي',
    hideKeyboard: 'إخفاء الكيبورد',
    endTurn: 'أنهي الدور',
    guessesLeft: 'التخمينات المتبقية',
    noClueYet: 'في انتظار التلميح…',
    reflectActiveBanner: 'انعكاس مفعّل! التخمين الجاي لو كان من كروت فريقكم هيتحسب للخصم وينهي الدور',
    reflectSwappedBadge: 'تبدّل لـ',
    bombChoiceBannerRed: 'قنبلة! قائد الأحمر يختار كارتاً من كروت فريقه ليتكشف',
    bombChoiceBannerBlue: 'قنبلة! قائد الأزرق يختار كارتاً من كروت فريقه ليتكشف',
    bombChoiceYourAction: 'اختر كارتاً مظللاً من لون فريقك الآن!',
    bombCounter: 'قنابل',
    clueHistory: 'سجل التلميحات',
    eventLog: 'الأحداث',
    players: 'اللاعبون',
    noClues: 'لا توجد تلميحات بعد',
    noEvents: 'لا توجد أحداث بعد',
    wonBannerRed: 'فاز الفريق الأحمر!',
    wonBannerBlue: 'فاز الفريق الأزرق!',
    winReasonAll: 'كشف جميع كروته بنجاح',
    winReasonBomb: 'بسبب فتح الخصم للقنبلة الثانية في الوضع الكبير',
    fullMapRevealed: 'تم كشف الخريطة الكاملة للجميع',
    statsCorrect: 'تخمينات صحيحة',
    statsWrong: 'أخطاء',
    statsShields: 'حمايات',
    statsBombs: 'قنابل',
    statsReflectors: 'عواكس',
    remainingCards: 'متبقٍ',
    streakLabel: 'سلسلة',
    hostChangedToast: 'انتقل دور الهوست إلى',
    reconnectedToast: 'تمت استعادة مكانك في الغرفة بنجاح',
    serverError: 'تعذر الاتصال بالسيرفر',
    roomNotFound: 'كود الغرفة غير صحيح',
    kbArabic: 'عربي',
    kbEnglish: 'EN',
    kbDigits: 'أرقام',
    kbEmoji: 'إيموجي',
    kbBackspace: 'مسح',
    kbClear: 'تفريغ',
    emojiLimitNote: 'حد أقصى 3 إيموجي',
    neutral: 'محايد',
  },
  en: {
    brand: 'Shefra',
    brandAlt: 'شفرة',
    tagline: 'Accountless real-time team word-clue board game with Bomb, Reflector, and Shield mechanics.',
    createRoom: 'Create Room',
    joinRoom: 'Join Room',
    roomCode: 'Room Code',
    roomCodePlaceholder: 'e.g. K7P4M',
    nickname: 'Nickname',
    nicknamePlaceholder: '2–16 characters',
    enterLobby: 'Enter Room',
    creating: 'Creating room…',
    joining: 'Joining…',
    back: 'Back',
    rules: 'Rules',
    close: 'Close',
    copyCode: 'Copy Code',
    copyLink: 'Copy Link',
    copied: 'Copied',
    leaveRoom: 'Leave',
    soundOn: 'Sound On',
    soundOff: 'Muted',
    lightMode: 'Light Mode',
    darkMode: 'Dark Mode',
    switchLang: 'عربي',
    redTeam: 'Red Team',
    blueTeam: 'Blue Team',
    redShort: 'Red',
    blueShort: 'Blue',
    spectators: 'Spectators',
    spymaster: 'Spymaster',
    guesser: 'Guesser',
    host: 'Host',
    disconnected: 'Offline',
    you: 'You',
    makeLeader: 'Make Spymaster',
    becomeLeader: 'Be Spymaster',
    stepDownLeader: 'Step down',
    joinTeam: 'Join',
    moveRed: 'Red',
    moveBlue: 'Blue',
    moveSpec: 'Watch',
    randomizeTeams: 'Randomize Teams',
    randomizeLeaders: 'Random Leaders',
    startGame: 'Start Game',
    newRound: 'New Round',
    settings: 'Round Settings',
    readOnlySettings: 'Read-only — Host controls settings',
    gameMode: 'Board Mode',
    modeNormal: 'Normal 5×5 (25)',
    modeBig: 'Big 7×6 (42)',
    turnTimer: 'Turn Timer',
    noTimer: 'None',
    seconds: 's',
    startingTeam: 'Starting Team',
    random: 'Random',
    specialCards: 'Special Mechanics',
    reflector: 'Reflector',
    bomb: 'Bomb',
    shield: 'Shield',
    wordPack: 'Word Pack',
    customWordsPlaceholder: 'Paste words separated by new line or comma…',
    customWordsCount: 'unique words',
    needMoreWords: 'Need at least',
    waitingHost: 'Waiting for the host to start the round…',
    needTwoLeaders: 'Assign one Spymaster per team before starting',
    guessersTip: 'At least one guesser per team is recommended',
    editName: 'Rename',
    save: 'Save',
    cancel: 'Cancel',
    dragHint: 'Drag your name or tap buttons to switch teams anytime',
    // Game screen
    cluePhaseRed: 'Red Spymaster is giving a clue',
    cluePhaseBlue: 'Blue Spymaster is giving a clue',
    guessPhaseRed: 'Red Team is guessing',
    guessPhaseBlue: 'Blue Team is guessing',
    yourTurnClue: 'Your turn! Enter one clue word and a number',
    yourTurnGuess: 'Your team turn! Click a card to guess',
    leaderViewNote: 'Spymaster view — secret colors visible only to you',
    leaderNoGuess: 'Spymasters cannot guess cards',
    submitClue: 'Submit Clue',
    cluePlaceholder: 'Word or emoji (no spaces)',
    clueNumber: 'Number',
    unlimited: '∞',
    keyboard: 'Keyboard & Emoji',
    hideKeyboard: 'Hide Keyboard',
    endTurn: 'End Turn',
    guessesLeft: 'Guesses left',
    noClueYet: 'Waiting for clue…',
    reflectActiveBanner: 'Reflection active! If your next guess is your own card, it flips for the opponent and ends the turn',
    reflectSwappedBadge: 'Swapped to',
    bombChoiceBannerRed: 'Bomb! Red Spymaster picks one of their unrevealed cards',
    bombChoiceBannerBlue: 'Bomb! Blue Spymaster picks one of their unrevealed cards',
    bombChoiceYourAction: 'Pick one highlighted card of your team now!',
    bombCounter: 'Bombs',
    clueHistory: 'Clue Log',
    eventLog: 'Events',
    players: 'Players',
    noClues: 'No clues yet',
    noEvents: 'No events yet',
    wonBannerRed: 'Red Team Wins!',
    wonBannerBlue: 'Blue Team Wins!',
    winReasonAll: 'Revealed all of their cards',
    winReasonBomb: 'Opponent triggered the second bomb in Big mode',
    fullMapRevealed: 'Full secret map revealed to everyone',
    statsCorrect: 'Correct',
    statsWrong: 'Wrong',
    statsShields: 'Shields',
    statsBombs: 'Bombs',
    statsReflectors: 'Reflectors',
    remainingCards: 'left',
    streakLabel: 'Streak',
    hostChangedToast: 'Host role passed to',
    reconnectedToast: 'Your seat in this room was restored',
    serverError: 'Could not reach game server',
    roomNotFound: 'Invalid room code',
    kbArabic: 'AR',
    kbEnglish: 'EN',
    kbDigits: '123',
    kbEmoji: 'Emoji',
    kbBackspace: 'Del',
    kbClear: 'Clear',
    emojiLimitNote: 'Max 3 emojis',
    neutral: 'Neutral',
  },
} as const;

export function teamName(team: Team, lang: Language): string {
  return team === 'red' ? TRANSLATIONS[lang].redShort : TRANSLATIONS[lang].blueShort;
}

export function formatEvent(ev: GameEventLog, lang: Language): string {
  const t = ev.team ? teamName(ev.team, lang) : '';
  const ot = ev.targetTeam ? teamName(ev.targetTeam, lang) : '';

  if (lang === 'ar') {
    switch (ev.type) {
      case 'game_start':
        return `بدأت الجولة — فريق ${t} يبدأ`;
      case 'clue':
        return `تلميح ${t}: «${ev.word}» (${ev.number})`;
      case 'reveal_own':
        return `${ev.player ?? t} كشف «${ev.word}» — صحيح (${t})`;
      case 'reveal_opponent':
        return `${ev.player ?? t} كشف «${ev.word}» — كارت الخصم (${ot})!`;
      case 'reveal_neutral':
        return `${ev.player ?? t} كشف «${ev.word}» — محايد`;
      case 'bomb_penalty_start':
        return `💣 ${ev.player ?? t} فتح قنبلة «${ev.word}»! قائد ${ot} يختار كارتاً`;
      case 'bomb_penalty_pick':
        return `💣 كُشف «${ev.word}» لفريق ${t}${ev.reason === 'timeout' ? ' (عشوائياً بعد انتهاء الوقت)' : ''}`;
      case 'bomb_penalty_safety':
        return `💣 قنبلة «${ev.word}»! قاعدة الأمان: باقي كارت واحد للخصم فلم يُكشف`;
      case 'bomb_shield_saved':
        return `🛡️ الحماية أنقذت ${t} من عقاب القنبلة «${ev.word}»!`;
      case 'bomb_instant_loss':
        return `💣💥 القنبلة الثانية في الوضع الكبير! خسر ${t} فوراً`;
      case 'reflector_triggered':
        return `🪞 عاكس في «${ev.word}»! استبدل بكارت مخفي لـ ${ot} وتفعّل الانعكاس للتخمين الجاي`;
      case 'reflector_reflected':
        return `🪞 انعكس التخمين! «${ev.word}» تحوّل واحتُسب لفريق ${ot} وانتهى الدور`;
      case 'reflector_shield_saved':
        return `🛡️ الحماية ألغت تأثير العاكس لـ ${t}`;
      case 'shield_earned':
        return `🛡️ حصل فريق ${t} على درع حماية (2 صح متتاليتين)`;
      case 'shield_used':
        return `🛡️ استُهلكت حماية ${t} واستمر الدور رغم «${ev.word}»`;
      case 'turn_end':
        return `انتهى دور ${t}${ev.reason === 'guesses_exhausted' ? ' (انتهت التخمينات)' : ''}`;
      case 'timer_expired':
        return `انتهى وقت دور ${t} وتحوّل الدور`;
      case 'host_changed':
        return `انتقل دور الهوست إلى ${ev.player}`;
      case 'win':
        return `فاز فريق ${t}!`;
      default:
        return '';
    }
  }

  switch (ev.type) {
    case 'game_start':
      return `Round started — ${t} goes first`;
    case 'clue':
      return `${t} clue: "${ev.word}" (${ev.number})`;
    case 'reveal_own':
      return `${ev.player ?? t} revealed "${ev.word}" — correct (${t})`;
    case 'reveal_opponent':
      return `${ev.player ?? t} revealed "${ev.word}" — opponent card (${ot})!`;
    case 'reveal_neutral':
      return `${ev.player ?? t} revealed "${ev.word}" — neutral`;
    case 'bomb_penalty_start':
      return `💣 ${ev.player ?? t} hit bomb "${ev.word}"! ${ot} Spymaster picks a card`;
    case 'bomb_penalty_pick':
      return `💣 "${ev.word}" revealed for ${t}${ev.reason === 'timeout' ? ' (random on timeout)' : ''}`;
    case 'bomb_penalty_safety':
      return `💣 Bomb "${ev.word}"! Safety rule: opponent had 1 card left, so none revealed`;
    case 'bomb_shield_saved':
      return `🛡️ Shield saved ${t} from bomb "${ev.word}"!`;
    case 'bomb_instant_loss':
      return `💣💥 Second bomb in Big mode! ${t} loses instantly`;
    case 'reflector_triggered':
      return `🪞 Reflector on "${ev.word}"! Swapped to hidden ${ot} card; reflection armed`;
    case 'reflector_reflected':
      return `🪞 Reflected! "${ev.word}" flipped to ${ot} and turn ended`;
    case 'reflector_shield_saved':
      return `🛡️ Shield blocked the Reflector effect for ${t}`;
    case 'shield_earned':
      return `🛡️ ${t} earned a Shield (2 correct in a row)`;
    case 'shield_used':
      return `🛡️ ${t} spent their Shield to continue after "${ev.word}"`;
    case 'turn_end':
      return `${t} turn ended${ev.reason === 'guesses_exhausted' ? ' (out of guesses)' : ''}`;
    case 'timer_expired':
      return `${t} timer expired`;
    case 'host_changed':
      return `Host role passed to ${ev.player}`;
    case 'win':
      return `${t} wins!`;
    default:
      return '';
  }
}
