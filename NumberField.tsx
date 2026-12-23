export default function NumberField({label,value,set,min,max,step='any'}:{
 label:string;value:string;set:(value:string)=>void;min?:string;max?:string;step?:string;
}) {
 return <label className="tool-field">{label}<input type="number" min={min} max={max}
  step={step} value={value} onChange={event=>set(event.target.value)}/></label>;
}
