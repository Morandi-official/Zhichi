// Profile storage and multiplayer messages use these permanent numeric slots.
// The first eight are available immediately. The rest match progress.js.
const cast=[
 ['沙狐菲洛','风铃小狐','菲洛的绿领结','听风的菲洛','沙丘向导菲洛'],
 ['雏菊兔朵莉','花田小朵莉','朵莉的花环','雏菊邮差','长耳朵莉'],
 ['熊猫竹团','竹林里的团团','团团的竹筏','春笋小团','听雨的竹团'],
 ['金毛麦奇','麦奇摇尾巴','面包师麦奇','麦奇的红围巾','金麦小队长'],
 ['红熊猫阿栗','枫叶阿栗','秋日小栗子','背包客阿栗','阿栗的树屋'],
 ['雪狼诺瓦','雪原小诺瓦','追光的诺瓦','诺瓦的雪橇','雪松守夜人'],
 ['月牙鸮咕咕','月光守夜人','星图师咕咕','咕咕的晚安曲','咕咕数星星'],
 ['莓果猫米露','米露的铃铛','奶油小米露','莓果点心师','米露的草莓园'],
 ['浪花水手','水獭泡泡','浪花领航员','贝壳收藏家','泡泡的帆船'],
 ['星星队长','白熊船长','寻星的北北','北北的罗盘','星光领航员'],
 ['林间骑士','松鼠小榛','护林员小榛','橡果小骑士','小榛的羽毛帽'],
 ['金羽乐手','吉他手啾啾','晨光小歌手','啾啾的琴弦','金羽吟游诗人'],
 ['柴犬主厨','可颂小厨师','柴犬小麦','小麦的面包店','黄油饼干师'],
 ['月影蝶','追月的绒绒','紫藤花精灵','绒绒的月光舞','月色小翅膀'],
 ['灯丸','提灯小丸子','守灯的暖暖','灯丸照夜路','暮光引路人'],
 ['蓝湾信使','翠鸟阿蓝','蓝湾小邮差','阿蓝的明信片','送信到海角'],
 ['青空飞龙','薄荷小龙','乘风的沐沐','沐沐的飞行课','云朵领航员'],
 ['晨曦狮王','狮子阳阳','日出小王子','阳阳的金鬃毛','草原守护者'],
 ['谜语法师','黑猫墨墨','星尘魔法师','墨墨的星星帽','月光解谜人'],
 ['花冠兔','玫瑰兔露茜','花园小裁缝','露茜的花冠','春天的织花师']
];
const index=i=>Number.isInteger(i)&&i>=0&&i<cast.length?i:0;
export const passRecipient=name=>name===cast[7][0]||name===cast[0][2];
export const heroName=i=>cast[index(i)][0];

// Never suggest the name that is currently in the field. The caller saves
// it only on confirmation, so switching avatars keeps a typed nickname.
export function nickname(i,previous=''){
 const choices=cast[index(i)].filter(name=>name!==previous.trim());
 return choices[Math.floor(Math.random()*choices.length)]
}

// One shared texture. Inset each viewport to avoid adjacent colours bleeding
// into circular masks on high-density displays and scaled room portraits.
export function portrait(i,size=45){
 const n=index(i),s=Number.isFinite(size)&&size>0?size:45;
 const x=Math.round((n%5+.5)*1402/5)-137,y=Math.round((Math.floor(n/5)+.5)*1122/4)-137;
 return '<svg class="avatar" width="'+s+'" height="'+s+'" aria-hidden="true" viewBox="'+x+' '+y+' 274 274"><image href="portraits/friends.webp" width="1402" height="1122"/></svg>'
}
