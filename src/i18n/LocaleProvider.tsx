import {createContext,useContext,type ReactNode} from "react";
import messages from "./workbench.en.json";
import type {MessageKey, MessageVars,Locale} from "./messages";
const dict:Record<string,string>=messages;
function t(key:MessageKey,vars?:MessageVars) {let text=dict[key]??key;if(vars)for(const[k,v]of Object.entries(vars))text=text.replaceAll("{"+k+"}",String(v));return text;}
const context=createContext<{locale:Locale;t:typeof t}>({locale:"en",t});
export function LocaleProvider({children}:{children:ReactNode}){return <context.Provider value={{locale:"en",t}}>{children}</context.Provider>}
export function useLocale(){return useContext(context)}
export function useT(){return useLocale().t}
