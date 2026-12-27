// Run from Plugins on an empty deck. Optionally add Orbit.mp4 to the background first.
// All shapes, captions, chart, table, poll, and speaker notes are native editable layers.
const first = stage.currentSlide
if (!first || first.children.length || figma.getSlideGrid().flat().length !== 1)
  throw new Error('Choose a blank, one-slide presentation.')
const dark = '#111326', sky = '#CAD8FF', white = '#FAF9F5', gray = '#A4AECF'
const ink = '#16192E', orange = '#F77342', paper = '#F3EFE8', accent = '#3D38F5'
const regular = { family: 'Inter', style: 'Regular' }
const bold = { family: 'Inter', style: 'Bold' }
const mono = { family: 'JetBrains Mono', style: 'Medium' }
await Promise.all([regular,bold,mono].map(name => figma.loadFontAsync(name)))
const paint = color => [figma.util.solidPaint(color)]
const size = (n,x,y,w,h) => {
  n.resize(w,h)
  n.x=x
  n.y=y
  return n
}
const box = (name,x,y,w,h,color,radius=0) => {
  const n=figma.createRectangle()
  n.name=name
  n.fills=paint(color)
  n.cornerRadius=radius
  return size(n,x,y,w,h)
}
const disc = (name,x,y,d,color) => {
  const n=figma.createEllipse()
  n.name=name
  n.fills=color?paint(color):[]
  return size(n,x-d/2,y-d/2,d,d)
}
const title = (name,value,x,y,fs,color,face=bold,tracking=-4,leading=108) => {
  const n=figma.createText()
  n.fontName=face
  n.fontSize=fs
  n.letterSpacing={unit:'PERCENT', value:tracking}
  n.lineHeight={unit:'PERCENT', value:leading}
  n.characters=value
  n.name=name
  n.fills=paint(color)
  n.x=x
  n.y=y
  return n
}
const small = (name,text,x,y,color) => title(name,text,x,y,23,color,mono,1.5,124)
const body = (name,text,x,y,color) => title(name,text,x,y,38,color,regular,-1.7,135)
const textLine = (n,c) => {
  n.strokes=paint(c)
  n.strokeWeight=2
  return n
}
const nav = (n,c) => {
  disc('Index · marker',118,95,20,orange)
  small('Index · wordmark','ORBIT',145,80,c)
  small('Index · folio','0'+n+' / 06',1698,80,c)
}
const go = (x,y,label,target,dark=false) => {
  const bg=box('Navigation surface',x,y,304,76,dark?ink:white,38)
  const txt=title('Navigation label',label,x+32,y+21,28,dark?white:ink,bold,-2,118)
  const arrow=title('Navigation arrow','→',x+230,y+9,43,dark?white:ink,regular,0,115)
  const group=figma.group([bg,txt,arrow],stage.currentSlide)
  group.name=label
  stage.setLink(group,target)
}
function scene(label,index,fill,notes){
  const slide=figma.createSlide()
  slide.name=label
  slide.fills=paint(fill)
  stage.setNotes(slide,notes)
  stage.setTransition(slide,{style:'DISSOLVE',duration:.43})
  nav(index,fill===dark?sky:ink)
  return slide
}
first.name='Orbit'
if(stage.getPlayback(first)){
  stage.setPlayback(first,{autoplay:true,muted:true,loop:true,controls:false})
}else{
  first.fills=paint(dark)
  disc('Planet',1430,502,838,sky)
  disc('Moon',932,750,72,orange)
}
stage.setNotes(first,'Запустите показ. В заставке два спутника движутся вокруг одной планеты. Попросите зрителей проследить за меньшим спутником.\n\nВидео хранится внутри файла. Планета и её спутники вымышлены.')
stage.setTransition(first,{style:'DISSOLVE',duration:.52})
small('Title · category','НЕБЕСНАЯ МЕХАНИКА',112,84,sky)
title('Title','Orbit',94,293,238,white,bold,-7,104)
title('Title · question','Почему один спутник\nобгоняет другой?',112,592,53,white,regular,-2.4,119)
const intro=scene('Две орбиты',2,paper,'Представьте два спутника на круговых орбитах вокруг одной планеты. Меньший спутник движется по внутренней орбите.\n\nПереключите слайд, чтобы сравнить периоды обращения.')
stage.setTransition(intro,{style:'SMART_ANIMATE',duration:1.1})
function diagram(step){
  const x=1372,y=550
  for(const [name,r] of [['Внешняя орбита',357],['Внутренняя орбита',225]]){
    const orbit=disc(name,x,y,r*2)
    textLine(orbit,'#AAA8BA')
    orbit.strokeAlign='CENTER'
  }
  disc('Планета',x,y,236,ink)
  disc('Отблеск',x-24,y-24,149,'#343857')
  disc('Полюс',x-30,y-25,112,'#454B7B')
  const near=step?Math.PI*.83:Math.PI*1.83
  const far=step?Math.PI*.49:-Math.PI*.01
  disc('Спутник А',x+225*Math.cos(near),y+225*Math.sin(near),42,accent)
  disc('Спутник Б',x+357*Math.cos(far),y+357*Math.sin(far),62,orange)
  disc('A · точка',126,929,24,accent)
  small('A · легенда','БЛИЖНИЙ',158,914,ink)
  disc('Б · точка',370,929,24,orange)
  small('Б · легенда','ДАЛЬНИЙ',402,914,ink)
}
title('Heading · radii','Одна планета.\nДве орбиты.',100,284,100,ink,bold,-5.5,105)
body('Explanation · radii','Ближний спутник проходит круг\nза две условные единицы времени.',109,603,ink)
diagram(false)
const periods=scene('Период обращения',3,paper,'Сравните, как изменились положения спутников за одну единицу времени. Радиусы выбраны так, что отношение периодов равно двум. Для круговых орбит вокруг одного тела отношение периодов равно отношению радиусов в степени 3/2.')
title('Heading · ratio','2 : 1',97,248,203,ink,bold,-6.5,106)
body('Explanation · ratio','За то же время ближний спутник\nпроходит полкруга, а дальний\nтолько четверть.',110,560,ink)
diagram(true)
const poll=scene('Вопрос залу',4,dark,'Задайте вопрос залу. Для голосования с телефонов откройте «Поделиться» и запустите сеанс в локальной сети. В одиночном режиме можно ответить прямо на слайде. Правильный ответ — в восемь раз.')
title('Heading · poll','А если\nещё дальше?',100,331,102,white,bold,-5.4,102)
body('Explanation · poll','Увеличим радиус орбиты\nв четыре раза.',108,614,sky)
const question=stage.createInteraction({kind:'poll',question:'Во сколько раз вырастет период обращения?',choices:['В два раза','В четыре раза','В восемь раз']},{x:963,y:294,width:844,height:480})
question.name='Голосование'
const graph=scene('Закон Кеплера',5,paper,'Для двух круговых орбит вокруг одного тела T₂/T₁ = (r₂/r₁)^(3/2). Увеличение радиуса в 4 раза увеличивает период в 8 раз.\n\nЩёлкните для появления таблицы. График и таблица редактируются двойным щелчком или кнопкой в правой панели.')
title('Heading · result','В восемь раз',102,179,105,ink,bold,-5.3,103)
const ratio=title('Equation','4 × √4 = 8',101,400,99,accent,bold,-4.8,115)
body('Explanation · result','Период растёт быстрее радиуса.',108,541,ink)
const rows=[['Радиус','Период'],['×1','×1'],['×2','×2,83'],['×3','×5,20'],['×4','×8']]
const table=stage.createTable({rows,header:true,banded:false,lines:'rows',align:'center',color:'#D2CEFA',fontSize:29},{x:110,y:665,width:662,height:318})
table.name='Радиус и период'
const curve=stage.createChart({title:'Период обращения',kind:'line',labels:['1','1,5','2','2,5','3','3,5','4'],series:[{name:'Период',values:[1,1.837,2.828,3.953,5.196,6.548,8],color:accent}]},{x:876,y:352,width:926,height:625})
curve.name='Зависимость периода от радиуса'
stage.animate(curve,{style:'FADE',duration:.58,trigger:'AFTER_PREVIOUS',order:0})
stage.animate(table,{style:'SLIDE_FROM_BOTTOM',duration:.48,trigger:'ON_CLICK',order:1})
const outro=scene('Финал',6,dark,'Спросите, с чем связано изменение скорости. По кнопке можно вернуться к анимированной заставке. Все фигуры и подписи в схеме остаются редактируемыми.')
const ring=disc('Орбита',1660,820,1430)
textLine(ring,sky)
ring.strokeWeight=3
const ring2=disc('Орбита · внутренняя',1660,820,1000)
textLine(ring2,orange)
ring2.strokeWeight=65
disc('Спутник',1114,358,97,white)
title('Heading · outro','Чем дальше,\nтем дольше.',99,300,142,white,bold,-5.7,105)
go(108,856,'К началу',first)
figma.setSlideGrid([[first,intro,periods],[poll,graph,outro]])
stage.setCurrentSlide(first)
go(108,866,'Начать',intro)
figma.currentPage.selection=[]
figma.closePlugin('Orbit · '+figma.getSlideGrid().flat().length)
