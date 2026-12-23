/** Localized, bounded diagnostics. Never stringify an arbitrary upstream error object or display a raw payload. */
export function optionRequestProblem(status:number|null,ru=false):string{
 const text=(a:string,b:string)=>ru?b:a;
 const msg=status===401?text("Sign in to access this source.","Войдите, чтобы получить доступ к источнику."):
  status===403?text("This account is not authorized for this source.","У аккаунта нет доступа к этому источнику."):
  status===404?text("The requested chain is not available at this source.","Запрошенная цепочка не найдена у источника."):
  status===429?text("The source rate-limited requests. Wait before retrying.","Источник ограничил частоту запросов. Подождите перед повтором."):
  status===408||status===504?text("The source did not respond in time.","Источник не ответил вовремя."):
  status!=null&&status>=500?text("The data source did not return a usable response.","Источник данных не вернул пригодный ответ."):
  text("No usable response from the option data source.","Нет пригодного ответа от источника опционных данных.");
 return status && Number.isInteger(status)&&status>=100&&status<600 ? `${msg} (HTTP ${status})` : msg;
}
