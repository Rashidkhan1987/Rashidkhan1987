// Telegram reply-keyboard actions use ordinary message updates; no callback subscription required.
export const labels={
 memoryOn:'Включить память',memoryOff:'Отключить память',
 shareOn:'Передача администратору',shareConfirm:'Согласен на передачу',
 shareOff:'Отключить передачу',menu:'Настройки и помощь'
};
export function menuAction(text){
 return Object.keys(labels).find(key=>labels[key]===String(text||'').trim())||null;
}
export function menuKeyboard(confirm=false){
 return {keyboard:[
  ...(confirm?[[{text:labels.shareConfirm}]]:[]),
  [{text:labels.memoryOn},{text:labels.memoryOff}],
  [{text:labels.shareOn},{text:labels.shareOff}],
  [{text:labels.menu}]
 ],resize_keyboard:true,is_persistent:true};
}
