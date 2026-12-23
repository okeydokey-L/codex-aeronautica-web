import {useId,useState} from 'react';
import type {InputHTMLAttributes} from 'react';
import {Upload} from 'lucide-react';
// The enclosing field label activates this keyboard-accessible native input.
export default function FilePicker({onChange,disabled,...props}:InputHTMLAttributes<HTMLInputElement>) {
 const id=useId();const [filename,setFilename]=useState('');
 return <span className={'file-picker'+(disabled?' is-disabled':'')}><input {...props} id={props.id||id} type="file" disabled={disabled} onChange={async event=>{
  const input=event.currentTarget;
  setFilename(input.files?.[0]?.name||'');
  try {await onChange?.(event);}
  finally {setFilename(input.files?.[0]?.name||'');}
 }}/><span className="file-picker-action"><Upload size={16}/>选择本机文件</span><span className="file-picker-name" role="status">{filename||'尚未选择文件'}</span></span>;
}
