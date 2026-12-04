import {parse, integer, binary, combineTerms, join, movable, terms, factors, splitSign, transfer, distribute, simplify, inverse, notation, rationalValue, improperFraction, practiceEquations, isSolved} from './ligningsregning.js?v=drop-fraction-v1';

const form = document.querySelector('#equation-form');
const panels = [document.querySelector('#equation-left'),document.querySelector('#equation-right')];
const status = document.querySelector('#equation-status');
const solvedStatus = document.querySelector('#equation-solved');
const steps = document.querySelector('#equation-steps');
const undo = document.querySelector('#equation-undo');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let input = form.elements.left;
let options = [];
let history = [];
let selected;
let dragged;
let practiceRound = false;
let editing = false;
let nextTimer;
const newEquation = document.querySelector('#equation-new');
const level = document.querySelector('#equation-level');
const practiceByLevel = {1:practiceEquations(1),2:practiceEquations(2)};

function element(tag, text, className) {
  const node=document.createElement(tag);
  if (text!==undefined) node.textContent=text;
  if (className) node.className=className;
  return node;
}
function button(text, action, className) {
  const control=element('button',text,className);
  control.type='button';
  control.addEventListener('click',action);
  return control;
}

function math(node, grouped=false) {
  const {kind,left,right,value}=node;
  const span=element('span');
  if (grouped) span.append('(');
  if (kind==='fraction') {
    const fraction=element('span',undefined,'equation-fraction');
    fraction.append(math(left),math(right));
    span.append(fraction);
  } else if (kind==='mixed') {
    span.classList.add('equation-mixed');
    span.append(math(integer(node.whole)),
      math(binary('fraction',integer(node.numerator),integer(node.denominator))));
  } else if (kind==='power') {
    const exponent=element('sup');
    exponent.append(math(right));
    span.append(math(left,['sum','product','negative','power'].includes(left.kind) || (left.kind==='integer' && left.value<0)),exponent);
  } else if (kind==='root') {
    const radicand=math(value,value.kind==='sum');
    radicand.classList.add('equation-root');
    span.append('√',radicand);
  } else if (kind==='plusminus'||kind==='negative') {
    span.append(kind==='plusminus'?'±':'−',math(value,value.kind==='sum'));
  } else if (kind==='sum') {
    const sign=splitSign(right);
    span.append(math(left),sign.negative?' − ':' + ',math(sign.value,sign.value.kind==='sum'));
  } else if (kind==='product') {
    span.append(math(left,left.kind==='sum'),productSign(left,right),math(right,right.kind==='sum'));
  } else {
    span.append(notation(node));
  }
  if (grouped) span.append(')');
  return span;
}

function productSign(left,right) {
  return left.kind==='integer' && ['sum','variable','power'].includes(right.kind) ? '' : ' × ';
}

function matchingTerm(source,target) {
  if (!source || source===target || source.from!==target.from ||
      source.kind!=='term' || target.kind!=='term') return null;
  return combineTerms(source.value,target.value);
}
function mergeTerms(source,target,combined,animateDrag=false) {
  const from=target.from;
  const next=current().slice();
  const parts=terms(next[from]).flatMap((term,index)=>{
    if (index===source.index) return [];
    if (index===target.index) return combined.kind==='integer' && combined.value===0 ? [] : [combined];
    return [term];
  });
  next[from]=join(parts,'sum') ?? combined;
  save(next,'Saml '+notation(source.value)+' og '+notation(target.value)+' til '+notation(combined)+'.',
    from,animateDrag ? source.control : undefined);
  panels[from].querySelector('.equation-math').focus();
}
function select(move) {
  const combined=matchingTerm(selected,move);
  if (combined) {
    mergeTerms(selected,move,combined);
    return;
  }
  if (selected===move && move.kind==='term') {
    const reduced=simplify(move.value);
    if (reduced) {
      const parts=terms(current()[move.from]);
      parts[move.index]=reduced;
      useSimplification(move.from,join(parts,'sum'));
      return;
    }
  }
  selected=selected===move ? undefined : move;
  refreshSelection();
  if (selected) status.textContent='Valgt: '+notation(selected.value)+'. Klik på kassen på den anden side af lighedstegnet for at flytte leddet.';
  else status.textContent='';
}
function refreshSelection() {
  for (const [index,panel] of panels.entries()) {
    const isTarget=Boolean(selected && index!==selected.from);
    panel.classList.toggle('is-target',isTarget);
    panel.tabIndex=isTarget ? 0 : -1;
    panel.setAttribute('aria-label',(index===0?'Venstre side':'Højre side')+
      (isTarget ? ', tryk Enter for at flytte det valgte led hertil' : ''));
  }
  for (const move of options) {
    if (move.control.tagName==='BUTTON') move.control.setAttribute('aria-pressed',String(move===selected));
    else move.control.classList.toggle('is-selected',move===selected);
  }
}
function moveChip(move,value,grouped=false,prefix='') {
  const fraction=improperFraction(move.value);
  const control=button(undefined,()=>{
    if (fraction && !matchingTerm(selected,move)) {
      const next=current().slice();
      const parts=terms(next[move.from]);
      parts[move.index]=fraction;
      next[move.from]=join(parts,'sum');
      save(next,asFractionDescription(move.value,fraction),move.from);
      panels[move.from].querySelector('.equation-math').focus();
    } else select(move);
  },'equation-chip');
  control.append(prefix,math(value,grouped));
  control.setAttribute('aria-label',fraction ? 'Skriv '+notation(move.value)+' som brøk'
    : 'Vælg '+(prefix || '')+notation(value)+' til flytning');
  bindDrag(control,move);
  return control;
}
function bindDrag(control,move) {
  control.draggable=true;
  move.control=control;
  options.push(move);
  control.addEventListener('dragstart',event=>{
    dragged=move;
    selected=move;
    event.dataTransfer.setData('text/plain',notation(move.value));
    event.dataTransfer.effectAllowed='move';
    refreshSelection();
  });
  control.addEventListener('dragover',event=>{
    if (!matchingTerm(dragged,move)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect='move';
    control.classList.add('is-hovered');
  });
  control.addEventListener('dragleave',()=>control.classList.remove('is-hovered'));
  control.addEventListener('drop',event=>{
    const combined=matchingTerm(dragged,move);
    if (!combined) return;
    event.preventDefault();
    event.stopPropagation();
    control.classList.remove('is-hovered');
    mergeTerms(dragged,move,combined,true);
    dragged=undefined;
  });
  control.addEventListener('dragend',()=>{
    for (const hovered of document.querySelectorAll('.equation-chip.is-hovered')) hovered.classList.remove('is-hovered');
    dragged=undefined;
    selected=undefined;
    refreshSelection();
  });
}
function current() {return history.at(-1).sides;}
function save(next, description, animateSide, departingControl) {
  const oldRect=departingControl?.getBoundingClientRect();
  const ghost=oldRect && !reducedMotion.matches ? departingControl.cloneNode(true) : null;
  history.push({sides:next,description});
  selected=undefined;
  render();
  status.textContent=description;
  const panel=panels[animateSide];
  if (!panel) return;
  if (ghost) {
    ghost.classList.add('equation-ghost');
    ghost.setAttribute('aria-hidden','true');
    ghost.tabIndex=-1;
    Object.assign(ghost.style,{left:oldRect.left+'px',top:oldRect.top+'px'});
    document.body.append(ghost);
    const target=panel.querySelector('.equation-math').getBoundingClientRect();
    const x=target.left+target.width/2-oldRect.left-oldRect.width/2;
    const y=target.top+target.height/2-oldRect.top-oldRect.height/2;
    const motion=ghost.animate([
      {transform:'translate(0,0)',opacity:1},
      {transform:'translate('+x+'px,'+y+'px)',opacity:0}
    ],{duration:270,easing:'ease-in-out'});
    motion.finished.then(()=>ghost.remove(),()=>ghost.remove());
  }
  if (!reducedMotion.matches) {
    panel.querySelector('.equation-math').animate([
      {transform:'scale(1)'},
      {transform:'scale(1.11,.88)'},
      {transform:'scale(.96,1.07)'},
      {transform:'scale(1)'}
    ],{duration:375,delay:ghost ? 190 : 0,easing:'ease-out'});
  }
}

function moveAcross(move) {
  if (!move) return;
  const {next,to,description}=transfer(current(),move.from,move);
  save(next,description,to,move.control);
  panels[to].querySelector('.equation-math').focus();
}
function asFractionDescription(before,fraction) {
  return 'Skriver det blandede tal '+notation(before)+' som brøken '+notation(fraction)+'.';
}
function useSimplification(from,reduced) {
  const before=current()[from];
  const next=current().slice();
  next[from]=reduced;
  let description='Forenkler '+notation(before)+' til '+notation(reduced)+'.';
  if (reduced.kind==='mixed') {
    description='Skriver '+notation(before)+' som det blandede tal '+notation(reduced)+'.';
  } else if (before.kind==='mixed') {
    description=asFractionDescription(before,reduced);
  } else if (before.kind==='fraction' && before.left.kind==='integer' && before.right.kind==='integer' &&
      reduced.kind==='fraction' && Math.abs(reduced.right.value)<Math.abs(before.right.value)) {
    const divisor=Math.abs(before.right.value/reduced.right.value);
    description='Forkorter brøken ved at dividere tæller og nævner med '+divisor+'.';
  }
  save(next,description,from);
  panels[from].querySelector('.equation-math').focus();
}

function calculation(expression, reduced, from) {
  const control=button(undefined,()=>useSimplification(from,reduced),'equation-chip');
  control.setAttribute('aria-label',expression.kind==='mixed'
    ? 'Skriv '+notation(expression)+' som brøk' : 'Beregn '+notation(expression));
  control.append(math(expression));
  return control;
}

function applyDistribution(from,index,move) {
  if (move?.from!==from || move.kind!=='factor') return false;
  const reduced=distribute(current()[from],move.index,index);
  if (!reduced) return false;
  const next=current().slice();
  next[from]=reduced;
  save(next,'Gang '+notation(move.value)+' med hvert led i parentesen.',from,move.control);
  panels[from].querySelector('.equation-math').focus();
  return true;
}

function groupTarget(part,from,index) {
  const control=button(undefined,()=>{
    if (!applyDistribution(from,index,selected)) status.textContent='Vælg en faktor, og træk den ind i parentesen.';
  },'equation-chip equation-group');
  control.append(math(part,true));
  control.setAttribute('aria-label','Gang den valgte faktor ind i '+notation(part));
  control.addEventListener('dragover',event=>{
    if (dragged?.from===from && dragged.kind==='factor') {
      event.preventDefault();
      control.classList.add('is-hovered');
    }
  });
  control.addEventListener('dragleave',()=>control.classList.remove('is-hovered'));
  control.addEventListener('drop',event=>{
    event.preventDefault();
    event.stopPropagation();
    control.classList.remove('is-hovered');
    if (applyDistribution(from,index,dragged)) dragged=undefined;
  });
  return control;
}

function renderSide(panel,expression,from) {
  const line=element('div',undefined,'equation-math');
  line.tabIndex=-1;
  line.setAttribute('aria-label',(from===0?'Venstre side: ':'Højre side: ')+notation(expression));
  const tools=element('div',undefined,'equation-side-tools');
  const possible=movable(expression).map(move=>({...move,from}));
  const simplified=improperFraction(expression) ?? simplify(expression);
  if (expression.kind==='sum') {
    terms(expression).forEach((term,index)=>{
      const sign=splitSign(term);
      const prefix=sign.negative?'−':index>0?'+':'';
      line.append(moveChip(possible[index],sign.value,sign.value.kind==='sum',prefix));
    });
  } else if (expression.kind==='product' && simplified &&
      factors(expression).every(part=>rationalValue(part))) {
    line.append(calculation(expression,simplified,from));
  } else if (expression.kind==='product') {
    const parts=factors(expression);
    parts.forEach((part,index)=>{
      if (index>0) line.append(productSign(parts[index-1],part));
      const move=possible.find(option=>option.kind==='factor' && option.index===index);
      const wholeTerm=part.kind==='variable' && possible.find(option=>option.kind==='term');
      const grouped=part.kind==='sum';
      if (grouped && possible.length) line.append(groupTarget(part,from,index));
      else if (wholeTerm) {
        const control=moveChip(wholeTerm,part);
        control.title='Flyt hele leddet '+notation(wholeTerm.value);
        control.setAttribute('aria-label',control.title);
        line.append(control);
      } else line.append(move ? moveChip(move,part,grouped) : math(part,grouped));
    });
  } else if (expression.kind==='fraction') {
    if (simplified) {
      const control=calculation(expression,simplified,from);
      if (possible.length) {
        const move=possible[0];
        const denominator=control.querySelector('.equation-fraction').lastElementChild;
        denominator.classList.add('equation-denominator');
        control.title='Klik for at beregne brøken. Træk nævneren, eller vælg den med Skift+Enter.';
        control.setAttribute('aria-keyshortcuts','Shift+Enter');
        control.addEventListener('keydown',event=>{
          if (event.key==='Enter' && event.shiftKey) {
            event.preventDefault();
            select(move);
          }
        });
        bindDrag(denominator,move);
      }
      line.append(control);
    } else if (possible.length) {
      const fraction=element('span',undefined,'equation-fraction');
      fraction.append(math(expression.left),moveChip(possible[0],possible[0].value));
      line.append(fraction);
    } else line.append(math(expression));
  } else if (simplified) {
    line.append(calculation(expression,simplified,from));
  } else if (possible.length) {
    line.append(moveChip(possible[0],expression));
  } else line.append(math(expression));
  const action=inverse(current(),from);
  if (action) {
    tools.append(button(expression.kind==='root'?'Opløft i anden':'Tag kvadratrod',()=>{
      if (action.next) save(action.next,action.description,action.to);
      else status.textContent=action.description;
    }));
  }
  if (tools.childElementCount) panel.replaceChildren(line,tools);
  else panel.replaceChildren(line);
}

function cancelNextPractice() {
  clearTimeout(nextTimer);
  nextTimer=undefined;
}
function updateNextPractice(solved) {
  if (!practiceRound || !solved || editing) {
    cancelNextPractice();
    return;
  }
  if (nextTimer===undefined) {
    nextTimer=setTimeout(()=>{
      nextTimer=undefined;
      loadPractice();
      status.textContent='Ny ligning klar.';
    },3000);
  }
}
function beginEditing() {
  editing=true;
  cancelNextPractice();
}

function render() {
  options=[];
  current().forEach((expression,index)=>renderSide(panels[index],expression,index));
  refreshSelection();
  steps.replaceChildren(...history.map(({sides,description})=>{
    const row=element('li');
    const equation=sides.map(notation).join(' = ').replaceAll(' × ',' · ');
    row.append(element('strong',equation));
    if (description) row.append(' · '+description.replaceAll(' × ',' · '));
    return row;
  }));
  undo.disabled=history.length<2;
  const solved=isSolved(current());
  solvedStatus.hidden=!solved;
  solvedStatus.textContent=solved?'Ligningen er løst!':'';
  updateNextPractice(solved);
}

for (const [index,panel] of panels.entries()) {
  panel.addEventListener('click',event=>{
    if (!selected || selected.from===index) return;
    event.preventDefault();
    event.stopPropagation();
    moveAcross(selected);
  },true);
  panel.addEventListener('keydown',event=>{
    if (event.target!==panel || !selected || selected.from===index ||
        (event.key!=='Enter' && event.key!==' ')) return;
    event.preventDefault();
    moveAcross(selected);
  });
  panel.addEventListener('dragover',event=>{
    if (dragged && dragged.from!==index) event.preventDefault();
  });
  panel.addEventListener('drop',event=>{
    if (!dragged || dragged.from===index) return;
    event.preventDefault();
    moveAcross(dragged);
    dragged=undefined;
  });
}
for (const field of [form.elements.left,form.elements.right]) {
  field.addEventListener('focus',()=>{input=field;});
  field.addEventListener('input',beginEditing);
}
form.addEventListener('click',event=>{
  const insertion=event.target.closest('[data-insert]')?.dataset.insert;
  if (!insertion) return;
  beginEditing();
  const start=input.selectionStart;
  const end=input.selectionEnd;
  const range=input.value.slice(start,end);
  const wrapped=insertion.includes('()');
  const text=wrapped ? insertion.replace('()', '('+range+')') : insertion;
  input.setRangeText(text,start,end,'end');
  if (wrapped && !range) input.setSelectionRange(start+insertion.length-1,start+insertion.length-1);
  input.focus();
});
function load(fromPractice = false) {
  try {
    const sides=[parse(form.elements.left.value),parse(form.elements.right.value)];
    cancelNextPractice();
    practiceRound=fromPractice;
    editing=false;
    history=[{sides}];
    selected=undefined;
    status.textContent='';
    render();
  } catch (error) {
    status.textContent=error.message;
  }
}
form.addEventListener('submit',event=>{
  event.preventDefault();
  load();
});
function loadPractice() {
  let equation;
  do {
    equation=practiceByLevel[level.value]();
  } while (equation[0]===form.elements.left.value && equation[1]===form.elements.right.value);
  [form.elements.left.value,form.elements.right.value]=equation;
  load(true);
}
newEquation.addEventListener('click',()=>{
  loadPractice();
  status.textContent='Ny ligning klar.';
});
undo.addEventListener('click',()=>{
  if (history.length<2) return;
  history.pop();
  selected=undefined;
  render();
  status.textContent='Sidste trin fortrudt.';
});
loadPractice();
