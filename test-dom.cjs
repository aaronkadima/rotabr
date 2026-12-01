/* Minimal DOM fixture shared by cockpit tests; strings match browser DOM semantics. */
function createHost(){const nodes=new Map();const host={innerHTML:'',querySelector(q){if(!nodes.has(q))nodes.set(q,{attrs:{},writes:{},_text:'',get textContent(){return this._text},set textContent(v){this._text=String(v)},innerHTML:'',getAttribute(k){return this.attrs[k]??null},setAttribute(k,v){this.attrs[k]=String(v);this.writes[k]=(this.writes[k]||0)+1},hasChildNodes(){return !!this.innerHTML},replaceChildren(){this.innerHTML=''}});return nodes.get(q)}};
return {host,nodes}}
module.exports={createHost};
