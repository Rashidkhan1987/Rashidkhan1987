// Existing plain text actions are still understood, but no keyboard is shown.
export const labels={
 memoryOn:'Включить память',memoryConsent:'Согласен на хранение профиля и последнего ответа',memoryOff:'Отключить память',
 shareOn:'Передача администратору',shareConfirm:'Согласен на передачу',
 shareOff:'Отключить передачу',menu:'Настройки и помощь'
};
export const memoryTerms='По желанию я могу хранить выбранные фитнес-параметры и общие темы до 90 дней с последнего обновления и последний ответ до 24 часов (для контекста до 2 часов). Исходные вопросы в этой памяти не хранятся. Если согласен, напиши: «Согласен на хранение профиля и последнего ответа». Отключить и удалить память можно словами «Отключить память».';
export const removeMenu={remove_keyboard:true};
export function menuAction(text){
 const value=String(text||'').trim().toLowerCase().replace(/[.!?]+$/u,'');
 return Object.keys(labels).find(key=>labels[key].toLowerCase()===value)||null;
}
