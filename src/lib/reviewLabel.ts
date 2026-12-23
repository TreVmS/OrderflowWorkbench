/** Public names of model review states (API model_validity), shared by Research and Labs. */
export const REVIEW_LABEL:Record<string,{en:string;ru:string}>={
  research:{ru:"Исследование",en:"Research"},supported:{ru:"Подтверждена",en:"Supported"},inconclusive:{ru:"Без вывода",en:"Inconclusive"},
  weakened:{ru:"Ослабла",en:"Weakened"},unsupported:{ru:"Не подтверждена",en:"Unsupported"},insufficient_data:{ru:"Мало данных",en:"Insufficient data"},
  not_registered:{ru:"Пересмотр не зарегистрирован",en:"No review registered"},review_due:{ru:"Ждёт проверки",en:"Review due"},review_unavailable:{ru:"Нет связи с реестром",en:"Registry unavailable"},
};

export const reviewLabel=(status:string|undefined,ru:boolean)=>{const s=status??"research";return REVIEW_LABEL[s]?.[ru?"ru":"en"]??s;};
