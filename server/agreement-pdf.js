// Small dependency-free PDF writer for local/offline demos. Standard PDF fonts;
// non-WinAnsi characters are represented as explicit Unicode code points.
const printable = value => String(value ?? '').normalize('NFC').replace(/₹/g,'INR ').replace(/[–—]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[^\x20-\x7e\n\r\t]/gu,c=>'[U+'+c.codePointAt(0).toString(16).toUpperCase()+']').replace(/\t/g,'    ');
const literal = v => '('+v.replace(/([\\()])/g,'\\$1')+')';
function wrap(value,width=84){return printable(value).split(/\r?\n/).flatMap(line=>{const out=[];while(line.length>width){let cut=line.lastIndexOf(' ',width);if(cut<1)cut=width;out.push(line.slice(0,cut));line=line.slice(cut).trimStart();}out.push(line);return out;});}
export function agreementPdf(o,customer,items){
 const lines=[];const add=(v,b=false)=>wrap(v,b?67:84).forEach(t=>lines.push({t,b}));
 add('UNSIGNED DEMO DRAFT - No real money charged. Not a legally executed agreement.',true);add('');
 add('ORDER AND CUSTOMER',true);add('Order: '+o.id+' | '+o.created);add('Customer: '+customer.name+' ('+customer.email+')');add('Delivery: '+o.address+' | PIN '+o.pin);add('');
 add('RENTED PRODUCTS',true);for(const i of items){add(i.name,true);add(`Quantity: ${i.qty} | Term: ${i.months} months | Monthly/unit: INR ${i.rate}`);add(`Installation: ${i.install_type || 'none'} | Per-unit fee: INR ${i.install_fee || 0}`);}
 add('');add('PAYMENT SUMMARY (SIMULATED)',true);add('Monthly rent: INR '+o.monthly);add('Refundable deposit: INR '+o.deposit);add('Installation: INR '+o.installation);add('Total first-rent discount: INR '+o.discount+(o.coupon?' ('+o.coupon+')':''));add('Initial test total: INR '+(o.monthly+o.deposit+o.installation-o.discount));add('Bundle portion: INR '+(o.bundle_discount||0));add('Payment status: '+(o.payment_status||'-'));if(o.slot_date)add('Installation slot (IST): '+o.slot_date+' '+o.slot_time);add('Payment reference: '+(o.payment_ref||'-'));add('');add('AGREEMENT TERMS | '+o.agreement_version,true);add(o.agreement_terms);add('');add('No signature or acceptance is recorded by this demonstration document.');
 const pages=[];for(let i=0;i<lines.length;i+=39)pages.push(lines.slice(i,i+39));
 const objects=[null,'<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];const kids=[];
 for(const [idx,page] of pages.entries()){
  let stream='0.09 0.22 0.18 rg 0 760 595 82 re f\n1 1 1 rg BT /F2 22 Tf 42 800 Td (Rent Eazyy) Tj ET\nBT /F2 12 Tf 42 779 Td (Rental agreement draft) Tj ET\n0.09 0.22 0.18 rg\n';
  page.forEach(({t,b},i)=>{stream+=`BT /${b?'F2':'F1'} ${b?11:9.8} Tf 42 ${733-i*17} Td ${literal(t)} Tj ET\n`;});
  stream+=`0.4 0.45 0.42 rg BT /F1 9 Tf 42 35 Td ${literal('DEMO ONLY | '+o.id+' | Page '+(idx+1)+' of '+pages.length)} Tj ET\n`;
  const p=objects.length,c=p+1;kids.push(p+' 0 R');objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${c} 0 R >>`,`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`);
 }
 objects[2]=`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
 let pdf='%PDF-1.4\n',offsets=[0];for(let i=1;i<objects.length;i++){offsets.push(Buffer.byteLength(pdf));pdf+=`${i} 0 obj\n${objects[i]}\nendobj\n`;}
 const xref=Buffer.byteLength(pdf);pdf+=`xref\n0 ${objects.length}\n0000000000 65535 f \n`+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return Buffer.from(pdf);
}
