import { integer, bytes, MAX_PAGE_BYTES, fail } from '../schema.mjs'

export function limitOf(x,def=20){return x===undefined?def:integer(x,'limit',1,50)}
export function page(rows,limit,map,cursor){let items=[],total=2;for(const row of rows.slice(0,limit)){const value=map(row),size=bytes(JSON.stringify(value))+1;if(total+size>MAX_PAGE_BYTES){if(!items.length)throw fail('LIMIT_EXCEEDED');break}items.push(value);total+=size}return {items,next_cursor:items.length<rows.length?cursor(rows[items.length-1]):null}}
