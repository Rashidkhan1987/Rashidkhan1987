'use strict';
// Each link was checked against the named publisher's exercise/video page.
const exerciseGroups={"chest": "Грудь", "back": "Спина", "lats": "Широчайшие", "midback": "Середина спины", "traps": "Трапеции", "lowerback": "Поясница", "shoulders": "Плечи", "arms": "Руки", "biceps": "Бицепс", "triceps": "Трицепс", "forearms": "Предплечья", "legs": "Ноги и ягодицы", "quads": "Квадрицепсы", "hamstrings": "Бицепс бедра", "glutes": "Ягодицы", "adductors": "Приводящие", "calves": "Икры", "core": "Корпус", "abs": "Пресс", "obliques": "Косые мышцы", "hyrox": "HYROX"};
const yt=id=>'https://www.youtube.com/watch?v='+id;
const exerciseCatalog=[
 ['squat','Присед со штангой','legs','Штанга','Квадрицепсы, ягодицы','back squat приседания','CrossFit',yt('ultWZbUMPL8'),'Стопы устойчивы, колени направлены вслед за носками. Сохраняй контролируемую глубину и не спеши при подъёме.',true],
 ['deadlift','Становая тяга','back','Штанга','Спина, ягодицы, задняя поверхность бедра','deadlift становая','CrossFit',yt('op9kVnSso6Q'),'Держи гриф рядом с ногами и начинай подъём за счёт разгибания ног и таза. Не переразгибай поясницу вверху.',true],
 ['rdl','Румынская тяга','legs','Штанга','Задняя поверхность бедра, ягодицы','rdl romanian deadlift','NASM',yt('xgusDooVfKU'),'Слегка согни колени, отводи таз назад и веди гриф близко к ногам. Остановись, пока можешь удерживать спину стабильно.',true],
 ['rdl-db','Румынская тяга с гантелями','legs','Гантели','Задняя поверхность бедра, ягодицы','dumbbell romanian deadlift','NASM',yt('aa57T45iFSE'),'Сохраняй небольшой сгиб коленей. Опускай гантели вдоль ног движением таза назад.',true],
 ['legpress','Жим ногами сидя','legs','Тренажёр','Квадрицепсы, ягодицы','leg press','PureGym',yt('qCR9bN3G1t4'),'Прижимай таз и спину к опоре. Выбери амплитуду, в которой таз не отрывается от сиденья.',true],
 ['hipthrust','Ягодичный мост с опорой','legs','Скамья, вес тела','Ягодицы','hip thrust мостик','PureGym',yt('7XuNzi5rcj4'),'Опирайся верхней частью спины на устойчивую скамью. Поднимай таз без избыточного прогиба в пояснице.',true],
 ['lunge','Выпады в ходьбе','legs','Вес тела','Квадрицепсы, ягодицы','walking lunges','CrossFit','https://www.crossfit.com/essentials/the-walking-lunge','Делай устойчивый шаг и мягко опускай заднее колено. Сохраняй баланс, прежде чем делать следующий шаг.',true],
 ['smith-bench','Жим лёжа в Смите','chest','Тренажёр Смита, скамья','Грудные, трицепсы, передние дельты','жим штанги в машине смита горизонтальный smith machine bench press','Gsport Fitness',null,'Ляг на горизонтальную скамью. Установи ограничители и плавно опускай гриф к груди, затем выжимай его вверх по направляющим.',true],
 ['bench','Жим штанги лёжа','chest','Штанга, скамья','Грудные, трицепсы','bench press жим лежа','PureGym',yt('CjHIKDQ4RQo'),'Плотно поставь стопы, удерживай лопатки на скамье. При работе со штангой используй страховку или страхующего партнёра.',true],
 ['pushup','Отжимания от пола','chest','Вес тела','Грудные, трицепсы, корпус','push up pushup','NASM',yt('WDIpL0pjun0'),'Сохраняй прямую линию от головы до таза, опускайся подконтрольно. Для упрощения используй возвышение под ладонями.',true],
 ['pullup','Подтягивания','back','Турник','Широчайшие, бицепсы','pull up pullup','PureGym','https://www.puregym.com/exercises/back/pull-up/pull-ups/','Без раскачки веди локти вниз и плавно возвращайся. Если сложно, начни с тренажёра с противовесом.',true],
 ['lat','Тяга верхнего блока','back','Блочный тренажёр','Широчайшие, бицепсы','lat pulldown вертикальная тяга','PureGym',yt('JGeRYIZdojU'),'Установи упоры для бёдер и тяни рукоять к верхней части груди. Не запрокидывай корпус и не тяни за голову.',true],
 ['row','Горизонтальная тяга сидя','back','Тренажёр','Мышцы спины, бицепсы','seated row тяга блока','NASM',yt('0R9ZQd3aM6s'),'Удерживай устойчивый корпус, направляй локти назад. Возвращай руки без рывка и не поднимай плечи к ушам.',true],
 ['shoulder','Жим гантелей над головой','shoulders','Гантели','Дельты, трицепсы','dumbbell shoulder press армейский жим','BarBend','https://barbend.com/dumbbell-shoulder-press/','Держи корпус устойчивым и не прогибай поясницу. Опускай гантели в комфортной для плеч амплитуде.',true],
 ['lateral','Разведения гантелей в стороны','shoulders','Гантели','Средние дельты','lateral raise махи','PureGym',yt('z-kOn7flIZg'),'Слегка согни локти и поднимай руки без маха корпусом. Выбирай вес, который позволяет контролировать опускание.',true],
 ['curl','Сгибание рук с гантелями','arms','Гантели','Бицепсы','bicep curl бицепс','PureGym',yt('MtXdEcW3Eog'),'Держи локти близко к туловищу. Сгибай руки и возвращай гантели без раскачки.',true],
 ['triceps','Разгибание рук на блоке','arms','Блочный тренажёр','Трицепсы','tricep pushdown трицепс','PureGym',yt('LXkCrxn3caQ'),'Сохраняй плечи неподвижными, разгибай локти. Не компенсируй движение наклоном корпуса.',true],
 ['plank','Планка','core','Вес тела','Мышцы корпуса','plank пресс','NASM',yt('mwlp75MS6Rg'),'Локти под плечами, корпус устойчив. Дыши спокойно; завершай подход, когда перестаёшь удерживать положение.',false],
 ['ski','SkiErg','hyrox','Лыжный эргометр','Корпус, спина, руки','лыжи скиерг ski erg','Concept2',yt('B0lIgT5PHc8'),'Начинай движение из устойчивой стойки, используй таз и корпус вместе с руками. Возвращай рукояти подконтрольно.',false],
 ['sledpush','Толкание саней','hyrox','Сани','Ноги, корпус','sled push сани толкать','ESN','https://nl.esn.com/en/blogs/news/sled-push-uebung-2-hyrox-serie','Удерживай стабильный корпус и делай короткие устойчивые шаги. Начинай с умеренного сопротивления.',false],
 ['sledpull','Тяга саней','hyrox','Сани, канат','Спина, руки, ноги','sled pull сани','ESN','https://www.esn.com/blogs/news/sled-pull-uebung-3-hyrox-serie','Держи опору устойчивой и тяни канат контролируемыми движениями. Не наматывай канат на кисти.',false],
 ['bbj','Бёрпи с прыжком в длину','hyrox','Вес тела','Всё тело','burpee broad jump берпи','ESN','https://www.esn.com/blogs/news/burpee-broad-jump-uebung-4-hyrox-serie','Вставай из бёрпи контролируемо, приземляйся мягко с согнутыми коленями. Увеличивай длину прыжка постепенно.',false],
 ['rowerg','RowErg','hyrox','Гребной эргометр','Ноги, спина, руки','row rowing гребля','Concept2',yt('4zWu1yuJ0_g'),'При тяге начинай ногами, затем подключай корпус и руки. Возврат выполняй в обратном порядке.',false],
 ['carry','Фермерская прогулка','hyrox','Гири или гантели','Хват, корпус, ноги','farmer carry farmers walk','PureGym',yt('8OtwXwrJizk'),'Сохраняй ровную стойку и одинаковый темп шагов. Разворачивайся без резкого скручивания корпуса.',false],
 ['sandbag','Выпады с сэндбэгом','hyrox','Мешок с песком','Ноги, ягодицы, корпус','sandbag lunges мешок','Fitnesse Training Club','https://www.teamfitnesse.com/hyroxvideos/v/station-7-sandbag-lunges','Расположи мешок устойчиво, контролируй шаг и положение колена. Сначала освой выпады без веса.',false],
 ['wallball','Wall Balls','hyrox','Медбол, мишень','Ноги, плечи, корпус','wall ball броски мяча','Fitnesse Training Club','https://www.teamfitnesse.com/hyroxvideos/v/station-8-wall-balls','Сохраняй устойчивость в приседе и используй разгибание ног для броска. Лови мяч подготовленными руками.',true],
 ["incline","Жим штанги на наклонной скамье","chest","Штанга, скамья","Грудные, трицепсы","наклонный жим в наклоне под углом incline barbell bench press","Gsport Fitness",null,"Опускай гриф к верхней части груди. Используй страховку.",true],
 ["incline-db","Жим гантелей на наклонной скамье","chest","Гантели, скамья","Грудные, трицепсы","наклонный жим в наклоне под углом incline dumbbell bench press","Gsport Fitness",null,"Поднимай обе гантели одновременно, плавно возвращай их к груди.",true],
 ["goblet","Присед с гантелью","legs","Гантель","Квадрицепсы, ягодицы","гоблет кубковый goblet squat","Gsport Fitness",null,"Держи гантель у груди, опирайся на всю стопу.",true],
 ["dbrow","Тяга гантели в наклоне","back","Гантель, скамья","Широчайшие, бицепсы","тяга одной рукой dumbbell row","Gsport Fitness",null,"Веди локоть к поясу, сохраняя корпус неподвижным.",true],
 ["dbpress","Жим гантелей лёжа на полу","chest","Гантели","Грудные, трицепсы","floor press","Gsport Fitness",null,"Плавно опускай руки до касания пола локтями.",true],
 ["wallpushup","Отжимания от стены","chest","Вес тела","Грудные, трицепсы","wall pushup","Gsport Fitness",null,"Сгибай руки, сохраняя корпус прямым.",true],
 ["airsquat","Приседания без веса","legs","Вес тела","Квадрицепсы, ягодицы","воздушные air squat","Gsport Fitness",null,"Сохраняй опору на всю стопу.",true],
 ["bridge","Ягодичный мост на полу","legs","Вес тела","Ягодицы","мостик glute bridge","Gsport Fitness",null,"Поднимай таз, сохраняя плечи на полу.",true],
 ["birddog","Птица-собака","core","Вес тела","Корпус, ягодицы","bird dog","Gsport Fitness",null,"Вытягивай противоположные руку и ногу, удерживая таз ровно.",true],
 ["deadbug","Мёртвый жук","core","Вес тела","Мышцы корпуса","dead bug","Gsport Fitness",null,"Поочерёдно вытягивай противоположные руку и ногу.",true],
 ["calf","Подъём на носки","legs","Вес тела","Икры","икры calf raise","Gsport Fitness",null,"Поднимай пятки и плавно опускай их.",true]
].map(([id,name,group,equipment,muscles,aliases,publisher,url,tip,strength])=>({id,name,group,equipment,muscles,aliases,publisher,url,tip,strength}));
// Stable IDs are used by the picker. The diary retains the displayed exercise name.
const primaryMuscles={"chest": "Грудные", "back": "Спина", "lats": "Широчайшие", "midback": "Середина спины", "traps": "Трапеции", "lowerback": "Разгибатели спины", "shoulders": "Дельты", "arms": "Руки", "biceps": "Бицепсы", "triceps": "Трицепсы", "forearms": "Предплечья", "legs": "Ноги", "quads": "Квадрицепсы", "hamstrings": "Задняя поверхность бедра", "glutes": "Ягодицы", "adductors": "Приводящие мышцы бедра", "calves": "Икры", "core": "Корпус", "abs": "Пресс", "obliques": "Косые мышцы живота", "hyrox": "Корпус"};
const groupParents={lats:'back',midback:'back',traps:'back',lowerback:'back',biceps:'arms',triceps:'arms',forearms:'arms',quads:'legs',hamstrings:'legs',glutes:'legs',adductors:'legs',calves:'legs',abs:'core',obliques:'core'};
const subgroups={lat:'lats',pullup:'lats',row:'midback',dbrow:'midback',deadlift:'lowerback hamstrings glutes',curl:'biceps',triceps:'triceps',squat:'quads glutes',airsquat:'quads glutes',legpress:'quads',goblet:'quads glutes',lunge:'quads glutes',rdl:'hamstrings glutes','rdl-db':'hamstrings glutes',hipthrust:'glutes',bridge:'glutes',calf:'calves',deadbug:'abs',plank:'abs',birddog:'lowerback'};
for(const [id,group,name,equipment,aliases,tip] of [
 ["lats-1", "lats", "Подтягивания широким хватом", "Турник", "wide grip pull up", "Тянись грудью к перекладине без раскачки."],
 ["lats-2", "lats", "Подтягивания обратным хватом", "Турник", "chin up", "Поверни ладони к себе и веди локти вниз."],
 ["lats-3", "lats", "Подтягивания нейтральным хватом", "Параллельные рукояти", "neutral grip", "Держи ладони друг к другу и опускайся плавно."],
 ["lats-4", "lats", "Подтягивания в гравитроне", "Гравитрон", "ассистированные", "Начни с опоры на платформу и подтянись без толчка."],
 ["lats-5", "lats", "Тяга верхнего блока узким хватом", "Блочный тренажёр", "вертикальная тяга", "Тяни узкую рукоять к верхней части груди."],
 ["lats-6", "lats", "Тяга верхнего блока обратным хватом", "Блочный тренажёр", "вертикальная тяга", "Разверни ладони к себе, веди локти вдоль тела."],
 ["lats-7", "lats", "Тяга верхнего блока одной рукой", "Блочный тренажёр", "одноручная", "Веди локоть к боку без разворота корпуса."],
 ["lats-8", "lats", "Тяга прямыми руками на блоке", "Блочный тренажёр", "пуловер стоя кроссовер", "Сохраняй небольшой сгиб локтей и веди гриф к бёдрам."],
 ["lats-9", "lats", "Пуловер с гантелью", "Гантель, скамья", "pullover", "Опускай гантель за голову в комфортной амплитуде."],
 ["lats-10", "lats", "Пуловер в тренажёре", "Тренажёр", "pullover", "Веди локти к рёбрам, сохраняя опору спины."],
 ["lats-11", "lats", "Вертикальная тяга в Хаммере", "Рычажный тренажёр", "hammer хамер", "Опускай рукояти без рывка, плечи держи внизу."],
 ["midback-1", "midback", "Тяга штанги в наклоне", "Штанга", "barbell row", "Зафиксируй наклон корпуса и тяни гриф к поясу."],
 ["midback-2", "midback", "Тяга штанги обратным хватом", "Штанга", "ейтса", "В наклоне тяни гриф к животу, локти близко к телу."],
 ["midback-3", "midback", "Тяга Т-грифа", "Т-гриф", "т гриф t bar row", "Веди рукоять к животу без разгибания корпуса."],
 ["midback-4", "midback", "Тяга Т-грифа с упором грудью", "Тренажёр", "т гриф", "Сохраняй контакт груди с подушкой до конца тяги."],
 ["midback-5", "midback", "Тяга двух гантелей в наклоне", "Гантели", "dumbbell row", "Удерживай корпус неподвижно, отводи оба локтя назад."],
 ["midback-6", "midback", "Тяга гантелей лёжа на скамье", "Гантели, наклонная скамья", "с упором грудью", "Прижми грудь к спинке и сведи лопатки вверху."],
 ["midback-7", "midback", "Горизонтальная тяга в Хаммере", "Рычажный тренажёр", "хамер hammer", "Тяни рукояти к корпусу, не отрывая грудь от опоры."],
 ["midback-8", "midback", "Тяга нижнего блока одной рукой", "Блочный тренажёр", "горизонтальная тяга", "Держи плечи на одном уровне, тяни рукоять к поясу."],
 ["midback-9", "midback", "Тяга нижнего блока широким хватом", "Блочный тренажёр", "горизонтальная", "Веди локти назад и тяни гриф к нижней части груди."],
 ["midback-10", "midback", "Австралийские подтягивания", "Низкая перекладина, вес тела", "обратная тяга", "Удерживай тело прямым и подтягивай грудь к перекладине."],
 ["midback-11", "midback", "Тяга в петлях TRX", "Петли TRX, вес тела", "трх", "Отклонись назад и подтяни корпус к рукоятям."],
 ["midback-12", "midback", "Тяга в Смите в наклоне", "Тренажёр Смита", "smith row", "Сохраняй наклон и веди гриф к поясу."],
 ["traps-1", "traps", "Шраги со штангой", "Штанга", "shrug", "Поднимай плечи вертикально, без вращения."],
 ["traps-2", "traps", "Шраги с гантелями", "Гантели", "shrug", "Поднимай оба плеча одновременно, не сгибая локти."],
 ["traps-3", "traps", "Шраги в Смите", "Тренажёр Смита", "shrug", "Веди плечи вверх по вертикали, затем плавно опускай."],
 ["traps-4", "traps", "Шраги на нижнем блоке", "Блочный тренажёр", "кроссовер", "Держи руки прямыми, поднимай и опускай плечи."],
 ["lowerback-1", "lowerback", "Гиперэкстензия", "Римский стул", "гиперэкстензии гиперэкстензация hyperextension", "Разгибайся до прямой линии тела без переразгибания."],
 ["lowerback-2", "lowerback", "Обратная гиперэкстензия", "Тренажёр", "reverse hyper", "Поднимай ноги до линии корпуса без маха."],
 ["lowerback-3", "lowerback", "Разгибание спины в тренажёре", "Тренажёр", "поясница", "Сохраняй таз у опоры и медленно выпрямляй корпус."],
 ["chest-1", "chest", "Жим гантелей лёжа", "Гантели, скамья", "горизонтальный dumbbell bench press", "На горизонтальной скамье поднимай гантели над грудью."],
 ["chest-2", "chest", "Жим в Смите на наклонной скамье", "Тренажёр Смита, скамья", "наклонный жим под углом в наклоне", "Установи ограничители и опускай гриф к верхней части груди."],
 ["chest-3", "chest", "Жим в Хаммере сидя", "Рычажный тренажёр", "хамер chest press", "Выставь рукояти на уровне груди и сохраняй опору спины."],
 ["chest-4", "chest", "Жим от груди в тренажёре", "Тренажёр", "жим сидя chest press", "Выжимай рукояти вперёд, не поднимая плечи."],
 ["chest-5", "chest", "Жим штанги на скамье с отрицательным наклоном", "Штанга, скамья", "головой вниз decline", "Зафиксируй ноги и работай со страховкой."],
 ["chest-6", "chest", "Разводка гантелей лёжа", "Гантели, скамья", "разведение разводки fly", "Своди руки по дуге с небольшим сгибом локтей."],
 ["chest-7", "chest", "Разводка гантелей на наклонной скамье", "Гантели, скамья", "разведение", "Сохраняй угол в локтях, своди руки над грудью."],
 ["chest-8", "chest", "Сведение рук в тренажёре", "Тренажёр бабочка", "бабочка пек дек pec deck", "Своди рукояти на уровне груди и медленно возвращай."],
 ["chest-9", "chest", "Сведение рук в кроссовере сверху", "Блочный тренажёр", "кроссовер", "Направляй рукояти от верхних блоков вниз и к центру."],
 ["chest-10", "chest", "Сведение рук в кроссовере снизу", "Блочный тренажёр", "кроссовер", "Своди руки снизу вверх к центру груди."],
 ["chest-11", "chest", "Отжимания на брусьях с наклоном", "Брусья, вес тела", "dips", "Слегка наклони корпус вперёд, опускайся без рывка."],
 ["chest-12", "chest", "Отжимания с ногами на возвышении", "Скамья, вес тела", "наклонные", "Поставь стопы на скамью и сохраняй корпус прямым."],
 ["chest-13", "chest", "Отжимания от скамьи", "Скамья, вес тела", "от опоры", "Поставь ладони на устойчивую опору и опусти грудь к ней."],
 ["shoulders-1", "shoulders", "Жим штанги стоя", "Штанга", "военный military press", "Веди гриф вверх перед лицом, удерживая корпус ровно."],
 ["shoulders-2", "shoulders", "Жим штанги сидя", "Штанга, скамья", "армейский", "Поднимай гриф от верхней части груди без прогиба."],
 ["shoulders-3", "shoulders", "Жим гантелей сидя", "Гантели, скамья", "shoulder press", "Поднимай гантели над плечами с опорой на спинку."],
 ["shoulders-4", "shoulders", "Жим Арнольда", "Гантели", "arnold press", "Плавно разворачивай ладони вперёд во время жима."],
 ["shoulders-5", "shoulders", "Жим на плечи в тренажёре", "Тренажёр", "жим вверх", "Настрой сиденье, чтобы рукояти начинали движение у плеч."],
 ["shoulders-6", "shoulders", "Подъём гантелей перед собой", "Гантели", "передняя дельта махи", "Подними руки до уровня плеч без раскачки."],
 ["shoulders-7", "shoulders", "Подъём диска перед собой", "Блин", "блин", "Держи диск двумя руками и поднимай до уровня плеч."],
 ["shoulders-8", "shoulders", "Отведение руки на нижнем блоке", "Блочный тренажёр", "махи в кроссовере", "Веди локоть в сторону без подъёма плеча."],
 ["shoulders-9", "shoulders", "Разведение рук в тренажёре на плечи", "Тренажёр", "средняя дельта", "Поднимай локти в стороны до комфортной высоты."],
 ["shoulders-10", "shoulders", "Разведение гантелей в наклоне", "Гантели", "задняя дельта махи", "Разводи локти в стороны, сохраняя наклон корпуса."],
 ["shoulders-11", "shoulders", "Обратная бабочка", "Тренажёр", "задняя дельта обратные разведения", "Прижми грудь к опоре и разведи руки назад."],
 ["shoulders-12", "shoulders", "Тяга каната к лицу", "Блочный тренажёр", "face pull фейс пул задняя дельта", "Тяни канат ко лбу, разводя концы в стороны."],
 ["shoulders-13", "shoulders", "Наружная ротация плеча с резинкой", "Резинка", "ротаторы", "Прижми локоть к боку и плавно поверни предплечье наружу."],
 ["biceps-1", "biceps", "Подъём штанги на бицепс", "Штанга", "сгибание рук стоя", "Удерживай локти у корпуса, опускай штангу плавно."],
 ["biceps-2", "biceps", "Подъём EZ-грифа на бицепс", "EZ-гриф", "изогнутая штанга", "Возьмись за изгибы грифа и сохраняй кисти ровными."],
 ["biceps-3", "biceps", "Молотковые сгибания", "Гантели", "молотки молот hammer curl", "Держи ладони обращёнными друг к другу."],
 ["biceps-4", "biceps", "Сгибания на скамье Скотта", "EZ-гриф, скамья Скотта", "бицепс скотт preacher", "Сохраняй плечи на подушке и не бросай гриф вниз."],
 ["biceps-5", "biceps", "Сгибания с гантелями на наклонной скамье", "Гантели, скамья", "бицепс", "Опусти руки по сторонам и сгибай их без выноса локтей."],
 ["biceps-6", "biceps", "Концентрированный подъём на бицепс", "Гантель", "сидя", "Упрись плечом во внутреннюю часть бедра и согни руку."],
 ["biceps-7", "biceps", "Сгибание рук на нижнем блоке", "Блочный тренажёр", "бицепс кроссовер", "Тяни рукоять к плечам без отклонения назад."],
 ["biceps-8", "biceps", "Сгибание рук в тренажёре", "Тренажёр", "бицепс машина", "Совмести локти с осью вращения рычага."],
 ["biceps-9", "biceps", "Сгибания Зоттмана", "Гантели", "zottman", "Поднимай ладонями вверх, опускай ладонями вниз."],
 ["triceps-1", "triceps", "Жим штанги узким хватом", "Штанга, скамья", "узкий жим", "Веди локти ближе к корпусу и используй страховку."],
 ["triceps-2", "triceps", "Французский жим лёжа", "EZ-гриф, скамья", "skull crusher", "Сгибай руки в локтях, удерживая плечи неподвижно."],
 ["triceps-3", "triceps", "Французский жим с гантелью сидя", "Гантель", "из за головы", "Удерживай гантель двумя руками и разгибай локти над головой."],
 ["triceps-4", "triceps", "Разгибание рук с канатом", "Блочный тренажёр", "трицепс верёвка верхний блок", "Разводи концы каната внизу, удерживая локти у боков."],
 ["triceps-5", "triceps", "Разгибание рук из-за головы в кроссовере", "Блочный тренажёр", "канат", "Разгибай локти, не меняя положение плеч."],
 ["triceps-6", "triceps", "Разгибание одной руки на блоке", "Блочный тренажёр", "трицепс", "Прижми локоть к боку и плавно разогни руку."],
 ["triceps-7", "triceps", "Разгибание руки с гантелью в наклоне", "Гантель", "кикбэк", "Зафиксируй плечо вдоль корпуса и выпрями локоть."],
 ["triceps-8", "triceps", "Отжимания на брусьях на трицепс", "Брусья, вес тела", "dips", "Сохраняй вертикальный корпус и веди локти назад."],
 ["triceps-9", "triceps", "Алмазные отжимания", "Вес тела", "узкие", "Расположи ладони близко друг к другу под грудью."],
 ["forearms-1", "forearms", "Сгибания кистей со штангой", "Штанга", "запястья", "Положи предплечья на опору ладонями вверх и сгибай кисти."],
 ["forearms-2", "forearms", "Разгибания кистей с гантелями", "Гантели", "запястья", "Положи предплечья на опору ладонями вниз и подними кисти."],
 ["forearms-3", "forearms", "Сгибания рук обратным хватом", "Штанга", "обратный бицепс", "Удерживай гриф ладонями вниз, кисти на линии предплечий."],
 ["forearms-4", "forearms", "Сжатие кистевого эспандера", "Эспандер", "хват", "Сожми рукояти и медленно отпусти их."],
 ["quads-1", "quads", "Фронтальный присед", "Штанга", "приседания со штангой на груди", "Удерживай гриф на передней части плеч, локти направь вперёд."],
 ["quads-2", "quads", "Приседания в Смите", "Тренажёр Смита", "smith squat", "Настрой ограничители, сохраняй опору на всю стопу."],
 ["quads-3", "quads", "Гакк-приседания", "Гакк-машина", "гак гакк присед hack squat", "Удерживай спину и таз у опоры при движении платформы."],
 ["quads-4", "quads", "Приседания в маятниковом тренажёре", "Маятниковый тренажёр", "маятник", "Контролируй опускание, не отрывай пятки."],
 ["quads-5", "quads", "Жим ногами под углом 45 градусов", "Тренажёр", "наклонный жим платформы", "Опускай платформу до сохранения контакта таза со спинкой."],
 ["quads-6", "quads", "Жим одной ногой", "Тренажёр", "жим ногами поочередно", "Расположи стопу на платформе, удерживай таз ровно."],
 ["quads-7", "quads", "Разгибание ног сидя", "Тренажёр", "разгибания ног в тренажёре", "Совмести колени с осью тренажёра и плавно выпрями ноги."],
 ["quads-8", "quads", "Разгибание одной ноги сидя", "Тренажёр", "квадрицепс", "Разгибай одну ногу без отрыва таза от сиденья."],
 ["quads-9", "quads", "Болгарские выпады с гантелями", "Гантели, скамья", "болгарский сплит присед", "Поставь заднюю стопу на опору, опускай таз вниз."],
 ["quads-10", "quads", "Выпады вперёд", "Вес тела", "выпад", "Шагни вперёд и вернись за счёт передней ноги."],
 ["quads-11", "quads", "Сплит-присед с гантелями", "Гантели", "выпады на месте", "Сохраняй положение стоп в разножке на протяжении подхода."],
 ["quads-12", "quads", "Зашагивания на тумбу", "Тумба, вес тела", "степ ап шаги", "Поставь всю стопу на опору и поднимись без прыжка."],
 ["hamstrings-1", "hamstrings", "Сгибание ног лёжа", "Тренажёр", "сгибания в тренажере бицепс бедра", "Удерживай таз на подушке, веди пятки к ягодицам."],
 ["hamstrings-2", "hamstrings", "Сгибание ног сидя", "Тренажёр", "сгибания в тренажере", "Зафиксируй бёдра под валиком и плавно согни колени."],
 ["hamstrings-3", "hamstrings", "Сгибание ноги стоя", "Тренажёр", "по одной", "Сгибай одну ногу, сохраняя бёдра параллельными."],
 ["hamstrings-4", "hamstrings", "Румынская тяга на одной ноге", "Гантели", "одноногая", "Отводи свободную ногу назад, сохраняя таз ровным."],
 ["hamstrings-5", "hamstrings", "Румынская тяга в Смите", "Тренажёр Смита", "smith rdl", "Отводи таз назад, сохраняя гриф близко к ногам."],
 ["hamstrings-6", "hamstrings", "Наклоны со штангой", "Штанга", "гуд морнинг good morning", "Слегка согни колени и отведи таз назад, сохраняя спину ровной."],
 ["hamstrings-7", "hamstrings", "Сгибание ног на фитболе", "Фитбол, вес тела", "мяч", "Подтяни мяч пятками к тазу, сохраняя таз на весу."],
 ["hamstrings-8", "hamstrings", "Сгибание ног со слайдерами", "Слайдеры, вес тела", "скольжение", "Из мостика подтягивай пятки к себе по полу."],
 ["glutes-1", "glutes", "Ягодичный мост со штангой", "Штанга, скамья", "хип траст hip thrust", "Обопрись лопатками на скамью, поднимай таз без прогиба."],
 ["glutes-2", "glutes", "Ягодичный мост в Смите", "Тренажёр Смита, скамья", "хип траст smith", "Настрой ограничители и поднимай таз до линии корпуса."],
 ["glutes-3", "glutes", "Ягодичный мост в тренажёре", "Тренажёр", "хип траст", "Расположи ремень на тазу, надавливай стопами в платформу."],
 ["glutes-4", "glutes", "Ягодичный мост на одной ноге", "Вес тела", "мостик", "Опирайся на одну стопу и поднимай таз без перекоса."],
 ["glutes-5", "glutes", "Отведение ноги назад в кроссовере", "Блочный тренажёр, манжета", "махи кикбэк", "Веди ногу назад без прогиба в пояснице."],
 ["glutes-6", "glutes", "Отведение ноги назад на четвереньках", "Вес тела", "ослиный удар donkey kick glute kickback", "Направь пятку вверх, сохраняя таз ровным."],
 ["glutes-7", "glutes", "Отведение ноги в сторону в кроссовере", "Блочный тренажёр, манжета", "махи", "Веди ногу вбок без наклона корпуса."],
 ["glutes-8", "glutes", "Разведение ног сидя", "Тренажёр", "разведения бёдер в тренажёре", "Разведи колени в стороны и медленно верни их."],
 ["glutes-9", "glutes", "Ракушка с резинкой", "Резинка", "clamshell", "Лёжа на боку разведи колени, сохраняя стопы вместе."],
 ["glutes-10", "glutes", "Выпады назад с гантелями", "Гантели", "обратные", "Шагни назад и вернись с опорой на переднюю стопу."],
 ["glutes-11", "glutes", "Присед сумо с гирей", "Гиря", "плие", "Разверни колени по направлению носков, опускай гирю между ног."],
 ["glutes-12", "glutes", "Тяга каната между ног", "Блочный тренажёр", "pull through", "Разгибай таз, направляя канат между ног вперёд."],
 ["adductors-1", "adductors", "Сведение ног сидя", "Тренажёр", "сведения ног в тренажере", "Плавно своди бёдра, опираясь спиной на спинку."],
 ["adductors-2", "adductors", "Приведение ноги в кроссовере", "Блочный тренажёр, манжета", "внутренняя часть бедра", "Веди ногу к средней линии без разворота таза."],
 ["adductors-3", "adductors", "Боковые выпады", "Вес тела", "выпад в сторону", "Шагни в сторону и отведи таз назад над опорной ногой."],
 ["adductors-4", "adductors", "Приседания плие с гантелью", "Гантель", "широкий присед", "Удерживай гантель между ног, колени направь по носкам."],
 ["calves-1", "calves", "Подъём на носки сидя", "Тренажёр", "камбаловидная", "Поднимай пятки с согнутыми коленями, не пружинь."],
 ["calves-2", "calves", "Подъём на носки в Смите", "Тренажёр Смита", "икры стоя", "Настрой ограничители, поднимайся на носки без раскачки."],
 ["calves-3", "calves", "Подъём на носки одной ногой", "Вес тела", "икры", "Придерживайся за опору и поднимай пятку одной ноги."],
 ["calves-4", "calves", "Жим носками в тренажёре", "Тренажёр для жима ногами", "икры платформа", "Сохраняй упор передней части стоп, двигай голеностопами."],
 ["calves-5", "calves", "Подъём на носки с гантелями", "Гантели", "икры стоя", "Удерживай гантели по бокам и медленно опускай пятки."],
 ["abs-1", "abs", "Скручивания на полу", "Вес тела", "пресс кранчи crunch", "Поднимай лопатки от пола без тяги за шею."],
 ["abs-2", "abs", "Обратные скручивания", "Вес тела", "нижний пресс", "Подкручивай таз к рёбрам без маха ногами."],
 ["abs-3", "abs", "Скручивания на верхнем блоке", "Блочный тренажёр", "молитва кроссовер", "На коленях приближай рёбра к тазу, удерживая канат."],
 ["abs-4", "abs", "Скручивания в тренажёре", "Тренажёр", "пресс", "Сгибай корпус, сохраняя таз на сиденье."],
 ["abs-5", "abs", "Подъём коленей в висе", "Турник, вес тела", "пресс", "Подтягивай колени без раскачки корпуса."],
 ["abs-6", "abs", "Подъём ног в висе", "Турник, вес тела", "пресс", "Поднимай ноги контролируемо, избегая раскачки."],
 ["abs-7", "abs", "Подъём ног лёжа", "Вес тела", "нижний пресс", "Опускай ноги лишь пока сохраняется опора поясницы."],
 ["abs-8", "abs", "Выкаты с роликом", "Ролик для пресса", "колесо", "Из положения на коленях выкатывай ролик без прогиба спины."],
 ["abs-9", "abs", "Складка", "Вес тела", "v up", "Одновременно подними ноги и корпус навстречу друг другу."],
 ["obliques-1", "obliques", "Русский твист", "Вес тела", "русские скручивания", "Поворачивай грудную клетку в стороны без рывков."],
 ["obliques-2", "obliques", "Велосипед лёжа", "Вес тела", "пресс", "Направляй плечо к противоположному колену."],
 ["obliques-3", "obliques", "Дровосек в кроссовере", "Блочный тренажёр", "woodchop", "Веди рукоять по диагонали сверху вниз с поворотом корпуса."],
 ["obliques-4", "obliques", "Жим Паллофа", "Блочный тренажёр", "pallof press", "Выжимай рукоять перед собой, удерживая корпус от поворота."],
 ["obliques-5", "obliques", "Боковые наклоны с гантелью", "Гантель", "косые", "Удерживай гантель в одной руке и медленно наклоняйся в сторону."],
 ["obliques-6", "obliques", "Касания пяток лёжа", "Вес тела", "косые", "Поочерёдно тянись ладонью к одноимённой пятке."]
])exerciseCatalog.push({id,group,name,equipment,muscles:primaryMuscles[group],aliases,tip,publisher:'Gsport Fitness',url:null,strength:true});
for(const e of exerciseCatalog){
 const ids=[e.group,...(subgroups[e.id]?.split(' ')||[])];
 e.groups=[...new Set([...ids,...ids.map(id=>groupParents[id]).filter(Boolean)])];
}
const normalizeExercise=s=>String(s||'').toLocaleLowerCase('ru').replace(/ё/g,'е').trim();
const exerciseAliases={'приседания со штангой':'squat','жим лежа':'bench','жим штанги лежа на скамье':'bench','отжимания':'pushup','жим ногами':'legpress','тяга горизонтального блока сидя':'row','махи гантелями в стороны':'lateral','выпады в движении':'lunge','подтягивания на турнике':'pullup'};
function exerciseWords(q){
 return normalizeExercise(q).split(/[^а-яa-z0-9]+/).filter(t=>t&&!['на','в','с','со','под','и','от'].includes(t))
  .map(t=>t.replace(/^смитт?(а|е|у|ом)?$/,'смит').replace(/^(кист|гриф|сгибан|разгибан|сведен|разведен|подъем|отведен|бицепс|трицепс|тренажер|машин|наклон|гантел|штанг|присед|скамь|отжиман|угл|подтягиван|блок)[а-я]*$/,'$1'));
}
// Build the search index once, including the labels used by the group filters.
const nameTerms=new Map(exerciseCatalog.map(e=>[e,exerciseWords(e.name)]));
const exerciseTerms=new Map(exerciseCatalog.map(e=>[e,exerciseWords([e.name,e.aliases,e.equipment,e.muscles,...e.groups.map(id=>exerciseGroups[id])].join(' '))]));
function findExercises(query='',group='all',strengthOnly=false){
 const terms=exerciseWords(query),key=normalizeExercise(query);
 const inclined=terms.length===2&&terms.includes('жим')&&terms.includes('наклон');
 const rank=e=>normalizeExercise(e.name)===key||exerciseAliases[key]===e.id?0:
  terms.every(t=>nameTerms.get(e).includes(t))?1:2;
 return exerciseCatalog.filter(e=>(!inclined||(e.group==='chest'&&!e.name.includes('отрицательным')))&&(group==='all'||e.groups.includes(group))&&(!strengthOnly||e.strength&&e.group!=='hyrox')&&
  (exerciseAliases[key]===e.id||terms.every(t=>exerciseTerms.get(e).some(w=>w.startsWith(t)))))
  .sort((a,b)=>rank(a)-rank(b));
}
function resolveExercise(q){
 const key=normalizeExercise(q);
 if(!key)return null;
 const exact=exerciseCatalog.find(e=>normalizeExercise(e.name)===key||exerciseAliases[key]===e.id);
 if(exact)return exact;
 const words=exerciseWords(q);
 if(words.includes('смит')&&words.includes('жим')&&words.every(t=>['жим','смит','лежа','тренажер','машин','штанг','горизонтальный','скамь'].includes(t)))return exerciseCatalog.find(e=>e.id==='smith-bench');
 const matches=findExercises(q,'all',true);
 return matches.length===1&&exerciseWords(q).every(t=>t.length>=2&&exerciseWords(matches[0].name+' '+matches[0].aliases).includes(t))?matches[0]:null;
}
function exerciseVideo(e){
 // Curated HTTPS links only; no client IDs, initData, health or fitness logs are attached.
 if(!exerciseCatalog.includes(e)||!e.url)return;
 if(tg?.openLink){try{tg.openLink(e.url);return}catch{}}
 window.open(e.url,'_blank','noopener,noreferrer');
}
// Device-local preferences are keyed by the authenticated account, never by the
// client being edited in the coach cabinet. Anonymous browsing is not persisted.
const exercisePreferenceMemory=new Map();
function exercisePreferences(){
 const key=typeof data!=='undefined'&&typeof data?.runKey==='string'&&data.runKey?'gsport:exercise-prefs:'+data.runKey:'';
 if(!key)return {key,favorites:[],recent:[]};
 if(exercisePreferenceMemory.has(key))return exercisePreferenceMemory.get(key);
 let saved={};try{saved=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{}
 const clean=ids=>Array.isArray(ids)?[...new Set(ids.filter(id=>exerciseCatalog.some(e=>e.id===id)||typeof id==='string'&&/^custom-[a-f0-9-]{36}$/.test(id)))]:[];
 const prefs={key,favorites:clean(saved.favorites),recent:clean(saved.recent).slice(0,20)};
 exercisePreferenceMemory.set(key,prefs);return prefs;
}
function saveExercisePreferences(prefs){
 if(!prefs.key)return;
 try{localStorage.setItem(prefs.key,JSON.stringify({favorites:prefs.favorites,recent:prefs.recent}))}catch{}
}
function rememberExercise(e){
 const prefs=exercisePreferences();if(!prefs.key||!exerciseCatalog.includes(e))return;
 prefs.recent=[e.id,...prefs.recent.filter(id=>id!==e.id)].slice(0,20);saveExercisePreferences(prefs);
}
function exerciseFavorite(e,refresh){
 const button=el('button',undefined,'exercise-star');button.type='button';
 const paint=()=>{const prefs=exercisePreferences(),active=prefs.favorites.includes(e.id);button.hidden=!prefs.key;button.textContent=active?'★':'☆';button.setAttribute('aria-pressed',String(active));button.setAttribute('aria-label',(active?'Убрать из избранного: ':'В избранное: ')+e.name)};
 button.addEventListener('click',()=>{const prefs=exercisePreferences();if(!prefs.key)return;
  prefs.favorites=prefs.favorites.includes(e.id)?prefs.favorites.filter(id=>id!==e.id):[...prefs.favorites,e.id];saveExercisePreferences(prefs);paint();refresh?.();
 });paint();return button;
}
// Filter against catalog equipment labels, not the exercise name. Multi-equipment
// entries may appear in more than one group; bodyweight is not "no equipment".
const exerciseEquipmentGroups=[
 ['all','Любое оборудование'],['barbell','Штанга / гриф'],['dumbbell','Гантели'],['machine','Тренажёры'],['cable','Блочные тренажёры'],['body','Вес тела'],['kettlebell','Гири'],['bands','Резинки / эспандер'],['bars','Турник / брусья'],['hybrid','Оборудование HYROX'],['other','Другое оборудование']
];
function exerciseEquipmentMatches(entry,group){
 const value=normalizeExercise(entry.equipment);
 const types={barbell:/штанг|(?:ez|т)-гриф/,dumbbell:/гантел/,machine:/тренажер|машина|гравитрон|римский стул/,cable:/блочный|кроссовер/,body:/вес тела/,kettlebell:/гир[яиь]/,bands:/резинк|эспандер/,bars:/турник|брусь|перекладин/,hybrid:/эргометр|сани|мешок с песком|медбол/};
 if(group==='all')return true;
 if(group==='other')return /фитбол|ролик|слайдер|петли trx|блин|тумба|параллельные рукояти/.test(value)||!Object.values(types).some(rule=>rule.test(value));
 return !!types[group]?.test(value);
}
function filteredExercises(query,group,mode,strengthOnly=false,equipment='all'){
 const items=findExercises(query,group,strengthOnly).filter(e=>exerciseEquipmentMatches(e,equipment));
 const prefs=exercisePreferences();
 if(mode==='favorites')return items.filter(e=>prefs.favorites.includes(e.id));
 if(mode==='recent')return prefs.recent.map(id=>items.find(e=>e.id===id)).filter(Boolean);
 return items;
}
function exerciseGroupControls(root,group,mode,choose,strengthOnly=false,equipment='all'){
 root.replaceChildren();
 const tabs=el('div',undefined,'exercise-modes');
 for(const [id,title] of [['catalog','Каталог'],['favorites','★ Избранное'],['recent','Недавние']]){
  const b=el('button',title);b.type='button';b.setAttribute('aria-pressed',String(mode===id));b.addEventListener('click',()=>choose(group,id));tabs.append(b);
 }
 root.append(tabs);
 const main=el('div',undefined,'exercise-main-groups'),parent=groupParents[group]||group;
 for(const id of ['all',...Object.keys(exerciseGroups).filter(id=>!groupParents[id]&&(!strengthOnly||id!=='hyrox'))]){
  const b=el('button',id==='all'?'Все':exerciseGroups[id]);b.type='button';b.setAttribute('aria-pressed',String(id===parent));b.addEventListener('click',()=>choose(id,mode));main.append(b);
 }
 root.append(main);
 const children=Object.keys(groupParents).filter(id=>groupParents[id]===parent);
 if(children.length){
  const sub=el('select',undefined,'exercise-subgroups');sub.setAttribute('aria-label','Подгруппа мышц');
  for(const id of [parent,...children]){const o=el('option',id===parent?'Вся группа · '+exerciseGroups[id]:exerciseGroups[id]);o.value=id;sub.append(o)}
  sub.value=group;sub.addEventListener('change',()=>choose(sub.value,mode));root.append(sub);
 }
 const equip=el('select',undefined,'exercise-equipment');equip.setAttribute('aria-label','Оборудование');
 for(const [id,label] of exerciseEquipmentGroups){const o=el('option',label);o.value=id;equip.append(o)}
 equip.value=equipment;equip.addEventListener('change',()=>choose(group,mode,equip.value));root.append(equip);
}
let exerciseFilter='all',exerciseMode='catalog',exerciseEquipment='all',exerciseBack='home';
function openExerciseCatalog(group='all',back='home'){
 exerciseFilter=Object.hasOwn(exerciseGroups,group)?group:'all';exerciseMode='catalog';exerciseEquipment='all';exerciseBack=back;$('exercise-search').value='';selectTab('exercises');
}
function renderExerciseCatalog(refreshFilters=true){
 $('exercise-ai').hidden=exerciseBack==='hyrox';
 const root=$('exercise-list'),filters=$('exercise-filters'),items=filteredExercises($('exercise-search').value,exerciseFilter,exerciseMode,false,exerciseEquipment);
 if(refreshFilters)exerciseGroupControls(filters,exerciseFilter,exerciseMode,(group,mode,equipment=exerciseEquipment)=>{exerciseFilter=group;exerciseMode=mode;exerciseEquipment=equipment;renderExerciseCatalog()},false,exerciseEquipment);
 $('exercise-count').textContent=items.length+' из '+exerciseCatalog.length;
 root.replaceChildren();
 if(!items.length){root.append(el('div',exerciseEquipment!=='all'?'Нет упражнений с выбранным оборудованием. Измени фильтр.':exerciseMode==='favorites'?'Нажми ★ рядом с упражнением, чтобы добавить его в избранное.':exerciseMode==='recent'?'Здесь появятся упражнения, выбранные при составлении тренировок.':'Упражнений не найдено. Попробуй другое название или группу.','empty'));return}
 let offset=0;
 const more=el('button','Показать ещё','secondary');more.type='button';
 function page(){
  more.remove?.();
  for(const e of items.slice(offset,offset+20)){
   const card=el('article',undefined,'exercise-card'),top=el('div',undefined,'exercise-top'),body=el('div',undefined,'exercise-meta');
   body.append(el('span',exerciseGroups[e.group],'exercise-category'),el('h3',e.name),el('p',e.equipment+' · '+e.muscles));top.append(body);
   const video=el('button','▶','exercise-play');video.type='button';video.setAttribute('aria-label','Видео: '+e.name);video.addEventListener('click',()=>exerciseVideo(e));if(e.url)top.append(video);
   if(typeof programView==='function'&&programView.thumbnail)top.append(programView.thumbnail(e,true));
   top.append(exerciseFavorite(e,()=>{if(exerciseMode==='favorites')renderExerciseCatalog(false)}));
   const details=el('details',undefined,'exercise-detail');details.append(el('summary','Подсказка по технике'),el('p',e.tip));
   const source=el('button','Смотреть видео · '+e.publisher+' ↗','text-button');source.type='button';source.addEventListener('click',()=>exerciseVideo(e));if(e.url)details.append(source);
   card.append(top,details);root.append(card);
  }
  offset+=20;
  if(offset<items.length)root.append(more);
 }
 more.addEventListener('click',page);page();
}
// A pending selection is isolated from the program until the explicit confirmation.
function openExerciseSelection({limit=1,exclude=[],onApply,title='Выбрать упражнения',single=false,allowCustom=false}){
 if(limit<1)return;
 const selected=new Map(),blocked=new Set(exclude),dialog=el('dialog',undefined,'exercise-batch-dialog');
 dialog.setAttribute('aria-label',title);
 const header=el('div',undefined,'exercise-dialog-head'),close=el('button','✕','exercise-dialog-close');
 close.type='button';close.setAttribute('aria-label','Закрыть');close.addEventListener('click',()=>dialog.close());
 header.append(el('h2',title),close);
 const search=el('input',undefined,'coach-search');search.type='search';search.placeholder='Название упражнения';search.maxLength=80;search.setAttribute('aria-label','Поиск упражнений');
 const filters=el('div',undefined,'exercise-filters'),list=el('div',undefined,'exercise-batch-list'),footer=el('div',undefined,'exercise-dialog-footer'),notice=el('small','','muted'),apply=el('button','Добавить','primary');
 apply.type='button';apply.disabled=true;
 let group='all',mode='catalog',equipment='all';
 const sync=()=>{apply.disabled=!selected.size;apply.textContent=single?'Заменить':('Добавить · '+selected.size);notice.textContent='Выбрано '+selected.size+' из '+limit};
 function render(reset=true){
  if(reset)list.scrollTop=0;
  list.replaceChildren();
  const custom=allowCustom&&group==='all'&&equipment==='all'?coachCustomExercises().filter(e=>exerciseWords(search.value).every(t=>exerciseWords(e.name+' '+e.muscles+' '+e.equipment).some(w=>w.startsWith(t)))&&(mode==='catalog'||mode==='favorites'&&exercisePreferences().favorites.includes(e.id))):[];
  const items=[...custom,...filteredExercises(search.value,group,mode,true,equipment)].filter(e=>!blocked.has(e.id)&&!blocked.has(normalizeExercise(e.name))&&!blocked.has(e.name.trim().toLowerCase()));
  if(!items.length){list.append(el('p','Нет доступных упражнений в этом списке.','muted'));return}
  let offset=0;const more=el('button','Показать ещё','secondary');more.type='button';
  function page(){
   more.remove?.();
   for(const e of items.slice(offset,offset+20)){
    const row=el('div',undefined,'exercise-batch-row'),pick=el('button',e.name,'exercise-batch-pick');pick.type='button';
    pick.setAttribute('aria-pressed',String(selected.has(e.id)));
    pick.addEventListener('click',()=>{
     if(selected.has(e.id))selected.delete(e.id);
     else if(single){selected.clear();selected.set(e.id,e)}
     else if(selected.size<limit)selected.set(e.id,e);
     else {notice.textContent='Можно выбрать до '+limit+' упражнений.';return}
     sync();
     // The whole list can include several pages; update existing buttons in place.
     for(const [id,b] of buttons)b.setAttribute('aria-pressed',String(selected.has(id)));
    });
    if(e.id.startsWith('custom-'))row.append(coachCustomThumb(e));else if(typeof programView==='function'&&programView.thumbnail)row.append(programView.thumbnail(e,true));
    row.append(pick,exerciseFavorite(e,()=>{if(mode==='favorites')render(false)}));list.append(row);buttons.set(e.id,pick);
   }
   offset+=20;if(offset<items.length)list.append(more);
  }
  const buttons=new Map();more.addEventListener('click',page);page();
 }
 function choose(g,m,e=equipment){group=g;mode=m;equipment=e;exerciseGroupControls(filters,group,mode,choose,true,equipment);render()}
 search.addEventListener('input',()=>render());
 apply.addEventListener('click',()=>{if(!selected.size||apply.disabled)return;apply.disabled=true;const items=[...selected.values()];if(onApply(items)===false){sync();return}items.forEach(rememberExercise);dialog.close()});
 footer.append(notice,apply);dialog.append(header,search);if(allowCustom&&coachExerciseAllowed()){const customButton=el('button','＋ Своё упражнение','secondary');customButton.type='button';customButton.addEventListener('click',()=>openCoachExerciseLibrary(()=>{if(dialog.open)render(false)}));dialog.append(customButton);coachExerciseRequest('list').then(()=>{if(dialog.open)render(false)}).catch(()=>{});}dialog.append(filters,list,footer);
 dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);
 choose(group,mode);sync();dialog.showModal();search.blur?.();
 return dialog;
}
function exercisePicker(input){
 const wrap=el('div',undefined,'exercise-picker'),list=el('div',undefined,'ex-results'),video=el('button','▶ Видео техники','text-button'),browse=el('button','Выбрать из базы','text-button');
 const groups=el('div',undefined,'ex-groups');
 groups.setAttribute('role','group');groups.setAttribute('aria-label','Группа мышц');
 const filters=new Map(),menu=el('select');
 menu.setAttribute('aria-label','Все группы мышц');
 menu.className='ex-menu';menu.hidden=true;
 menu.addEventListener('change',()=>showGroup(menu.value));
 let browsing=false;
 video.type=browse.type='button';wrap.append(browse,video,groups,list,menu);
 const selected=el('div',undefined,'ex-selected');selected.hidden=true;wrap.append(selected);
 function showGroup(id){
  menu.value=id;
  for(const [key,b] of filters)b.setAttribute('aria-pressed',String(key===id));
  renderItems(findExercises('',id,true));
  const active=filters.get(id);
  if(active)groups.scrollLeft=Math.max(0,active.offsetLeft-groups.offsetLeft-8);
 }
 function initGroups(){
  if(filters.size)return;
  for(const [id,title] of [['all','Все'],...Object.entries(exerciseGroups)]){
   const count=findExercises('',id,true).length;
   if(!count)continue;
   const option=el('option',title+' · '+count);
   option.value=id;menu.append(option);
   const chip=el('button',title);chip.type='button';
   chip.addEventListener('click',()=>showGroup(id));
   filters.set(id,chip);groups.append(chip);
  }
 }
 function match(all=false){
  list.replaceChildren();
  const q=input.value.trim(),current=resolveExercise(q);
  video.hidden=!current?.url;
  const exact=current&&normalizeExercise(current.name)===normalizeExercise(q);
  selected.hidden=true;selected.replaceChildren();
  if(current&&!all&&typeof programView==='function'&&programView.thumbnail){
   selected.append(programView.thumbnail(current),el('small','Удерживай рисунок, чтобы увидеть технику'));
   selected.hidden=false;
  }
  browsing=all;groups.hidden=menu.hidden=!all;
  browse.setAttribute('aria-expanded',String(all));
  browse.textContent=all?'Свернуть базу':exact?'Другие варианты':'Выбрать из базы';
  if(all){
   initGroups();showGroup(filters.has(current?.group)?current.group:'all');

   return;
  }
  if(!all&&(!q||exact))return;
  renderItems(findExercises(q,'all',true));
 }
 function renderItems(items){
  list.replaceChildren();list.scrollTop=0;
  if(!items.length)list.append(el('small','Нет в базе. Можно оставить своё название без анимации.'));
  const more=el('button','Показать ещё','text-button');more.type='button';
  let offset=0;
  function page(){
   more.remove?.();
   for(const e of items.slice(offset,offset+20)){
   const row=el('div',undefined,'ex-result'),pick=el('button',e.name);
   pick.type='button';
   if(typeof programView==='function'&&programView.thumbnail)row.append(programView.thumbnail(e));
   pick.addEventListener('click',()=>{
    input.value=e.name;rememberExercise(e);
    for(const type of ['change','input'])input.dispatchEvent?.(new Event(type,{bubbles:true}));
    match();
   });
   row.append(pick);list.append(row);
   }
   offset+=20;
   if(offset<items.length)list.append(more);
  }
  more.addEventListener('click',page);page();
 }
 browse.addEventListener('click',()=>match(!browsing));
 video.addEventListener('click',()=>{const item=resolveExercise(input.value);if(item?.url)exerciseVideo(item)});
 input.addEventListener('input',()=>match());match();return wrap;
}
$('exercise-training').addEventListener('click',()=>openExerciseCatalog('all','profile'));
$('exercise-hyrox').addEventListener('click',()=>openExerciseCatalog('hyrox','hyrox'));
$('exercise-journal').addEventListener('click',()=>openExerciseCatalog('all','journal'));
$('exercise-back').addEventListener('click',()=>selectTab(exerciseBack));
$('exercise-search').addEventListener('input',()=>renderExerciseCatalog(false));

$('exercise-ai').addEventListener('click',()=>{if(typeof openJournalAI==='function')openJournalAI()});



// Trainer-only library. Images are requested on demand and are not embedded in
// plans, dashboard snapshots, or AI prompts.
let coachExerciseState=null,coachExerciseEpoch=0;
const coachExerciseAllowed=()=>typeof data!=='undefined'&&data?.isOwner===true&&typeof tg!=='undefined'&&!!tg.initData;
function clearCoachExerciseLibrary(){coachExerciseEpoch++;coachExerciseState=null}
async function coachExerciseRequest(op,extra={}){
 if(!coachExerciseAllowed())throw Error('Доступ закрыт.');
 const session=tg.initData,epoch=coachExerciseEpoch;
 const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:session,action:'coach_exercises',op,...extra})}),out=await r.json();
 if(!coachExerciseAllowed()||tg.initData!==session||epoch!==coachExerciseEpoch)throw Error('Сеанс изменился.');
 if(!r.ok)throw Error(out.error||'Библиотека недоступна.');
 if(op!=='photo')coachExerciseState={...out,session};return out;
}
const coachCustomExercises=()=>coachExerciseAllowed()&&coachExerciseState?.session===tg.initData?coachExerciseState.items||[]:[];
function coachCustomThumb(entry){
 const box=el('div',undefined,'coach-custom-thumb');
 if(!entry.hasPhoto){box.append(el('span','—','muted'));return box}
 const b=el('button','Фото','secondary');b.type='button';box.append(b);
 b.addEventListener('click',async()=>{b.disabled=true;try{const out=await coachExerciseRequest('photo',{exerciseId:entry.id});if(box.isConnected===false)return;const img=el('img');img.src='data:image/jpeg;base64,'+out.image;img.alt=entry.name;box.replaceChildren(img)}catch(e){if(box.isConnected!==false)b.textContent='Повторить'}finally{b.disabled=false}});return box;
}
function openCoachExerciseLibrary(onChange=()=>{}){
 if(!coachExerciseAllowed())return;
 const dialog=el('dialog',undefined,'exercise-batch-dialog'),head=el('div',undefined,'exercise-dialog-head'),content=el('div',undefined,'exercise-batch-list'),status=el('p','','status'),close=el('button','✕','exercise-dialog-close');close.type='button';close.addEventListener('click',()=>dialog.close());
 head.append(el('h2','Свои упражнения'),close);dialog.append(head,status,content);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
 const session=tg.initData,current=()=>coachExerciseAllowed()&&session===tg.initData&&dialog.open&&dialog.isConnected!==false;
 let busy=false;
 const action=async(op,fields)=>{if(busy||!current())return;busy=true;status.textContent='Сохраняем…';try{await coachExerciseRequest(op,fields);if(current()){status.textContent='Сохранено';onChange();draw()}}catch(e){if(current())status.textContent=e.message}finally{busy=false}};
 function draw(){
  if(!current())return;content.replaceChildren();const add=el('button','＋ Своё упражнение','primary');add.type='button';add.addEventListener('click',()=>edit());content.append(add);
  const items=coachCustomExercises();if(!items.length)content.append(el('p','Добавь собственное упражнение и фотографию.','muted'));
  for(const x of items){
   const row=el('div',undefined,'coach-custom-exercise'),copy=el('div');copy.append(el('strong',x.name),el('small',x.muscles+' · '+x.equipment,'muted'));
   const editButton=el('button','Изменить','secondary');editButton.type='button';editButton.addEventListener('click',()=>edit(x));
   const del=el('button','Удалить','text-button');del.type='button';del.addEventListener('click',()=>confirmCoach('Удалить упражнение из своей базы? Назначенные планы останутся.',()=>action('delete',{exerciseId:x.id,revision:coachExerciseState.revision,confirm:true})));
   row.append(coachCustomThumb(x),copy,exerciseFavorite(x),editButton,del);content.append(row);
  }
 }
 function edit(x=null){
  content.replaceChildren();const form=el('form',undefined,'coach-form'),fields={};
  for(const [key,label] of [['name','Название'],['muscles','Группа мышц'],['equipment','Оборудование']]){
   const lab=el('label',label),input=el('input');input.required=true;input.maxLength=60;input.value=x?.[key]||'';lab.append(input);form.append(lab);fields[key]=input;
  }
  let photo;const file=el('input');file.type='file';file.accept='image/*';const imageLabel=el('label','Фото упражнения (по желанию)');imageLabel.append(file);form.append(imageLabel);
  if(x?.hasPhoto){const remove=el('button','Убрать фото','secondary');remove.type='button';remove.addEventListener('click',()=>{photo=null;file.value='';status.textContent='Фото будет удалено после сохранения.'});form.append(remove)}
  const submit=el('button','Сохранить упражнение','primary');submit.type='submit';const back=el('button','Отмена','secondary');back.type='button';back.addEventListener('click',draw);form.append(submit,back);content.append(form);
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(busy||!current()||submit.disabled)return;submit.disabled=true;status.textContent='Подготовка…';
   try{
    if(exerciseCatalog.some(v=>normalizeExercise(v.name)===normalizeExercise(fields.name.value))){status.textContent='Такое название уже есть в основном каталоге. Выбери другое.';return}
    if(file.files?.[0])photo=await coachPreparePhoto(file.files[0]);
    if(!current())return;
    await action('save',{...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value])),...(x?{exerciseId:x.id}:{}),...(photo!==undefined?{photo}:{}),revision:coachExerciseState.revision,confirm:true});
   }catch(e){if(current())status.textContent=e.message}finally{submit.disabled=false}
  });
 }
 status.textContent='Загружаем…';coachExerciseRequest('list').then(()=>{if(current()){status.textContent='';draw()}}).catch(e=>{if(current())status.textContent=e.message});
}
