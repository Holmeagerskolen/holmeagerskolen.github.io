export const integer = value => ({kind:'integer', value});
const variable = name => ({kind:'variable', name});
export const binary = (kind, left, right) => ({kind,left,right});
const unary = (kind, value) => ({kind,value});
const zero = integer(0);
const one = integer(1);

export function parse(source) {
  const tokens = source.replaceAll('²','^2').replaceAll('³','^3')
    .replaceAll('−','-').replaceAll('×','*').replaceAll('·','*').replaceAll('÷','/')
    .match(/\d+|[a-zA-Z()+*/^√-]|[^\s]/g) ?? [];
  if (tokens.length > 100) throw Error('Skriv en lidt kortere ligning.');
  let at = 0;
  const peek = () => tokens[at];
  const take = () => tokens[at++];
  function atom() {
    const token = take();
    if (token === '(') {
      const value = sum();
      if (take() !== ')') throw Error('Der mangler en slutparentes.');
      return value;
    }
    if (/^\d+$/.test(token ?? '')) {
      const value = Number(token);
      if (!Number.isSafeInteger(value)) throw Error('Tallet er for stort.');
      return integer(value);
    }
    if (/^[a-zA-Z]$/.test(token ?? '')) return variable(token);
    throw Error('Brug hele tal, bogstaver, +, −, ×, /, ^, √ og parenteser.');
  }
  function signed() {
    if (peek() === '+' || peek() === '-' || peek() === '√') {
      const token = take();
      const value = signed();
      return token === '+' ? value : token === '-' ? negate(value) : unary('root', value);
    }
    const base = atom();
    if (peek() !== '^') return base;
    take();
    return binary('power', base, signed());
  }
  function product() {
    let value = signed();
    while (peek() === '*' || peek() === '/' || /^(\d+|[a-zA-Z(√])$/.test(peek() ?? '')) {
      const operator = peek() === '*' || peek() === '/' ? take() : '*';
      value = binary(operator === '/' ? 'fraction' : 'product', value, signed());
    }
    return value;
  }
  function sum() {
    let value = product();
    while (peek() === '+' || peek() === '-') {
      const operator = take();
      const right = product();
      value = binary('sum', value, operator === '-' ? negate(right) : right);
    }
    return value;
  }
  if (!tokens.length) throw Error('Skriv noget på begge sider af lighedstegnet.');
  const result = sum();
  if (at !== tokens.length) throw Error('Tjek tegn og parenteser i ligningen.');
  return result;
}

const isInteger = (node, value) => node.kind === 'integer' && (value === undefined || node.value === value);
export function negate(node) {
  const {negative,value}=splitSign(node);
  if (negative) return value;
  if (isInteger(value)) return integer(value.value===0 ? 0 : -value.value);
  if (value.kind==='mixed') return {...value,whole:-value.whole};
  if (value.kind==='product') return binary('product',negate(value.left),value.right);
  return unary('negative',value);
}
export function splitSign(node) {
  if (isInteger(node) && node.value<0) return {negative:true,value:integer(-node.value)};
  if (node.kind==='mixed' && node.whole<0) return {negative:true,value:{...node,whole:-node.whole}};
  if (node.kind==='negative') {
    const {negative,value}=splitSign(node.value);
    return {negative:!negative,value};
  }
  if (node.kind==='product') {
    const left=splitSign(node.left);
    const right=splitSign(node.right);
    if (left.value!==node.left || right.value!==node.right) {
      return {negative:left.negative!==right.negative,value:binary('product',left.value,right.value)};
    }
  }
  return {negative:false,value:node};
}
function flatten(node, kind) {
  return node.kind === kind ? [...flatten(node.left,kind), ...flatten(node.right,kind)] : [node];
}
export const terms = node => flatten(node,'sum');
export const factors = node => flatten(node,'product');
export const join = (nodes, kind) => nodes.length ? nodes.reduce((left,right) => binary(kind,left,right)) : null;
const withTerm = (node, term) => isInteger(node,0) ? term : binary('sum',node,term);
const safe = value => Number.isSafeInteger(value) ? integer(value) : null;

function numeric(node, variableValue=NaN) {
  if (node.kind==='variable') return variableValue;
  if (isInteger(node)) return node.value;
  if (node.kind==='mixed') return node.whole+Math.sign(node.whole)*node.numerator/node.denominator;
  if (node.kind === 'negative') return -numeric(node.value,variableValue);
  if (node.kind === 'root') return Math.sqrt(numeric(node.value,variableValue));
  if (!node.left) return NaN;
  const a = numeric(node.left,variableValue);
  const b = numeric(node.right,variableValue);
  return {
    sum: () => a+b, product: () => a*b, fraction: () => a/b, power: () => a**b
  }[node.kind]();
}

export function movable(node) {
  if (node.kind === 'sum') return terms(node).map((value,index) => ({kind:'term',value,index}));
  if (node.kind === 'product') {
    const moves=factors(node).flatMap((value,index) =>
      isInteger(value) && value.value !== 0 ? [{kind:'factor',value,index}] : []);
    const term=monomial(node);
    if (term?.name && term.coefficient!==0) moves.push({kind:'term',value:node,index:0});
    return moves;
  }
  if (node.kind === 'fraction' && isInteger(node.right) && node.right.value !== 0) {
    return [{kind:'denominator',value:node.right}];
  }
  if (variablePower(node) || node.kind === 'negative' || (isInteger(node) && node.value!==0)) {
    return [{kind:'term',value:node,index:0}];
  }
  return [];
}

export function transfer(sides, from, move) {
  const to = 1-from;
  const next = sides.slice();
  const original = sides[from];
  const other = sides[to];
  if (move.kind === 'term') {
    next[from] = join(terms(original).filter((_,index)=>index!==move.index),'sum') ?? zero;
    next[to] = withTerm(other,negate(move.value));
    const {negative,value} = splitSign(move.value);
    return {next,to,description:(negative ? 'Læg ' : 'Træk ') + notation(value) + (negative ? ' til på begge sider.' : ' fra på begge sider.')};
  }
  if (move.kind === 'factor') {
    next[from] = join(factors(original).filter((_,index)=>index!==move.index),'product');
    next[to] = binary('fraction',other,move.value);
    return {next,to,description:'Dividér begge sider med ' + notation(move.value) + '.'};
  }
  next[from] = original.left;
  next[to] = binary('product',other,move.value);
  return {next,to,description:'Gang begge sider med ' + notation(move.value) + '.'};
}

export function distribute(node, factorIndex, groupIndex) {
  const parts=factors(node);
  const factor=parts[factorIndex];
  const group=parts[groupIndex];
  if (!factor || !isInteger(factor) || group?.kind!=='sum') return null;
  parts[groupIndex]=join(terms(group).map(term=>{
    const {negative,value}=splitSign(term);
    const expanded=(isInteger(value) ? safe(factor.value*value.value) : null)
      ?? binary('product',factor,value);
    return negative ? negate(expanded) : expanded;
  }),'sum');
  parts.splice(factorIndex,1);
  return join(parts,'product');
}

function gcd(a,b) {
  while (b) [a,b]=[b,a%b];
  return a;
}
function fractionParts(numerator,denominator) {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || denominator===0) return null;
  const divisor=gcd(Math.abs(numerator),Math.abs(denominator));
  return {numerator:numerator/divisor*Math.sign(denominator),denominator:Math.abs(denominator/divisor)};
}

export function rationalValue(node) {
  if (isInteger(node)) return {numerator:node.value,denominator:1};
  if (node.kind==='mixed') {
    return fractionParts(node.whole*node.denominator+Math.sign(node.whole)*node.numerator,node.denominator);
  }
  if (node.kind==='negative') {
    const value=rationalValue(node.value);
    return value ? {...value,numerator:-value.numerator} : null;
  }
  if (node.kind!=='fraction' && node.kind!=='product') return null;
  const left=rationalValue(node.left);
  const right=rationalValue(node.right);
  if (!left || !right) return null;
  return node.kind==='fraction'
    ? fractionParts(left.numerator*right.denominator,left.denominator*right.numerator)
    : fractionParts(left.numerator*right.numerator,left.denominator*right.denominator);
}

function fromRational({numerator,denominator}) {
  return denominator===1 ? integer(numerator) : binary('fraction',integer(numerator),integer(denominator));
}

export function improperFraction(node) {
  if (node.kind!=='mixed') return null;
  const value=rationalValue(node);
  return value ? fromRational(value) : null;
}

function variablePower(node) {
  if (node.kind==='variable') return {name:node.name,degree:1};
  if (node.kind==='power' && node.left.kind==='variable' && isInteger(node.right,2)) {
    return {name:node.left.name,degree:2};
  }
  return null;
}
function monomial(node) {
  const {negative,value}=splitSign(node);
  const sign=negative ? -1 : 1;
  if (isInteger(value)) return {coefficient:sign*value.value,name:'',degree:0};
  const power=variablePower(value);
  if (power) return {coefficient:sign,...power};
  if (value.kind==='product') {
    const parts=factors(value);
    const symbolic=parts.filter(part=>!isInteger(part));
    const term=symbolic.length===1 ? variablePower(symbolic[0]) : null;
    if (term) {
      const coefficient=parts.filter(part=>isInteger(part)).reduce((n,part)=>n*part.value,sign);
      if (Number.isSafeInteger(coefficient)) return {coefficient,...term};
    }
  }
  return null;
}
function fromMonomial(coefficient,name,degree=1) {
  if (!name || coefficient===0) return integer(coefficient);
  const base=degree===2 ? binary('power',variable(name),integer(2)) : variable(name);
  if (coefficient===1) return base;
  if (coefficient===-1) return negate(base);
  return binary('product',integer(coefficient),base);
}
function binomial(node) {
  const parts=terms(node).map(monomial);
  if (parts.length!==2) return null;
  const x=parts.find(part=>part?.degree===1 && part.coefficient===1);
  const constant=parts.find(part=>part?.degree===0);
  return x && constant ? {name:x.name,constant:constant.coefficient} : null;
}
function expandIdentity(node) {
  if (node.kind==='power' && isInteger(node.right,2)) {
    const base=binomial(node.left);
    if (!base) return null;
    const {name,constant}=base;
    const squared=safe(constant*constant);
    if (!squared || !Number.isSafeInteger(2*constant)) return null;
    const parts=[fromMonomial(1,name,2)];
    if (constant!==0) parts.push(fromMonomial(2*constant,name),squared);
    return join(parts,'sum');
  }
  if (node.kind==='product') {
    const left=binomial(node.left);
    const right=binomial(node.right);
    if (left && right && left.name===right.name && left.constant===-right.constant) {
      const constant=safe(-left.constant*left.constant);
      if (constant) return left.constant===0 ? fromMonomial(1,left.name,2)
        : binary('sum',fromMonomial(1,left.name,2),constant);
    }
  }
  return null;
}
export function combineTerms(left,right) {
  const leftNumber=rationalValue(left);
  const rightNumber=rationalValue(right);
  if (leftNumber && rightNumber) {
    const {numerator:a,denominator:b}=leftNumber;
    const {numerator:c,denominator:d}=rightNumber;
    const sum=fractionParts(a*d+c*b,b*d);
    return sum ? fromRational(sum) : null;
  }
  const a=monomial(left);
  const b=monomial(right);
  if (!a || !b || a.name!==b.name || a.degree!==b.degree) return null;
  const coefficient=a.coefficient+b.coefficient;
  return Number.isSafeInteger(coefficient) ? fromMonomial(coefficient,a.name,a.degree) : null;
}

function simplifyRoot(value) {
  if (!isInteger(value) || value.value<0) return null;
  const root=Math.sqrt(value.value);
  if (Number.isInteger(root)) return integer(root);
  for (let factor=2; factor*factor<=value.value && factor<=1000; factor++) {
    if (value.value%(factor*factor)!==0) continue;
    const remainder=simplifyRoot(integer(value.value/(factor*factor)));
    if (remainder?.kind==='product') {
      return binary('product',integer(factor*remainder.left.value),remainder.right);
    }
    if (isInteger(remainder ?? {})) return integer(factor*remainder.value);
    return binary('product',integer(factor),remainder ?? unary('root',integer(value.value/(factor*factor))));
  }
  return null;
}

function isFinalValue(node) {
  if (node.kind==='integer' || node.kind==='mixed') return true;
  if (node.kind==='fraction') {
    return isInteger(node.left) && isInteger(node.right) && node.right.value>1 &&
      gcd(Math.abs(node.left.value),node.right.value)===1;
  }
  if (node.kind==='root') return isInteger(node.value) && node.value.value>1 && !simplifyRoot(node.value);
  if (node.kind==='negative'||node.kind==='plusminus') return isFinalValue(node.value);
  return node.kind==='product' && isInteger(node.left) && Math.abs(node.left.value)>1 &&
    node.right.kind==='root' && isFinalValue(node.right);
}

export function isSolved(sides) {
  return sides.some((side,index)=>side.kind==='variable' && isFinalValue(sides[1-index]));
}

function simplifyAlgebraicFraction(numerator,denominator) {
  if (numerator.kind!=='sum') return null;
  const parts=terms(numerator);
  const entries=parts.map(monomial);
  if (isInteger(denominator) && Math.abs(denominator.value)>1 &&
      entries.every(entry=>entry && entry.coefficient%denominator.value===0)) {
    return join(entries.map(({coefficient,name,degree})=>fromMonomial(coefficient/denominator.value,name,degree)),'sum');
  }
  if (denominator.kind==='variable') {
    const canCancel=entries.map(entry=>entry?.name===denominator.name && entry.degree===1);
    // Keep an explicit denominator when cancelling would remove the domain restriction.
    if (canCancel.some(Boolean) && !canCancel.every(Boolean)) {
      return join(parts.map((part,index)=>canCancel[index]
        ? integer(entries[index].coefficient) : binary('fraction',part,denominator)),'sum');
    }
  }
  return null;
}

function reduceHere(node) {
  const expanded=expandIdentity(node);
  if (expanded) return expanded;
  const {kind,left,right,value} = node;
  if (kind === 'sum') {
    const parts=terms(node);
    for (let i=0;i<parts.length;i++) {
      for (let j=i+1;j<parts.length;j++) {
        const combined=combineTerms(parts[i],parts[j]);
        if (!combined) continue;
        parts[i]=combined;
        parts.splice(j,1);
        return join(parts.filter(part=>!isInteger(part,0)),'sum') ?? zero;
      }
    }
    if (parts.some(part=>isInteger(part,0))) return join(parts.filter(part=>!isInteger(part,0)),'sum') ?? zero;
  }
  if (kind==='fraction') {
    const reduced=simplifyAlgebraicFraction(left,right);
    if (reduced) return reduced;
  }
  if (kind==='fraction' || kind==='product') {
    const value=rationalValue(node);
    if (kind==='fraction' && isInteger(left) && isInteger(right) && value && value.denominator>1 &&
        Math.abs(value.numerator)>value.denominator) {
      return {
        kind:'mixed',
        whole:Math.trunc(value.numerator/value.denominator),
        numerator:Math.abs(value.numerator%value.denominator),
        denominator:value.denominator
      };
    }
    if (value && !(kind==='fraction' && isInteger(left,value.numerator) && isInteger(right,value.denominator))) {
      return fromRational(value);
    }
    if (kind==='product' && isInteger(left,1)) return right;
    if (kind==='product' && isInteger(right,1)) return left;
  }
  if (kind==='power' && isInteger(left) && isInteger(right) &&
      !(left.value===0 && right.value===0)) return safe(left.value**right.value);
  if (kind==='root') return simplifyRoot(value);
  return null;
}
export function simplify(node) {
  const direct=reduceHere(node);
  if (direct) return direct;
  if (node.left) {
    const left=simplify(node.left);
    if (left) return binary(node.kind,left,node.right);
    const right=simplify(node.right);
    return right ? binary(node.kind,node.left,right) : null;
  }
  if (node.kind==='negative'||node.kind==='root'||node.kind==='plusminus') {
    const reduced=simplify(node.value);
    if (reduced) return node.kind==='negative' ? negate(reduced) : unary(node.kind,reduced);
  }
  return null;
}

export function inverse(sides, from) {
  const node=sides[from];
  const other=sides[1-from];
  const value=numeric(other);
  if (!Number.isFinite(value)) return null;
  const next=sides.slice();
  if (node.kind==='power' && isInteger(node.right,2)) {
    if (value<0) return {description:'Et kvadrat kan ikke være negativt. Der er ingen reel løsning.'};
    next[from]=node.left;
    next[1-from]=value===0 ? unary('root',other) : unary('plusminus',unary('root',other));
    return {next,to:1-from,description:'Tag kvadratroden på begge sider. Husk både plus og minus.'};
  }
  if (node.kind==='root') {
    if (value<0) return {description:'En kvadratrod kan ikke være negativ. Der er ingen reel løsning.'};
    next[from]=node.value;
    next[1-from]=binary('power',other,integer(2));
    return {next,to:1-from,description:'Opløft begge sider i anden.'};
  }
  return null;
}

export function notation(node) {
  const {kind,value,left,right}=node;
  if (kind==='integer') return String(value).replace('-','−');
  if (kind==='variable') return node.name;
  if (kind==='mixed') return notation(integer(node.whole))+' '+node.numerator+'/'+node.denominator;
  if (kind==='negative') return '−'+(value.kind==='sum' ? '('+notation(value)+')' : notation(value));
  if (kind==='root') return '√('+notation(value)+')';
  if (kind==='plusminus') return '±'+notation(value);
  if (kind==='fraction') return '('+notation(left)+') / ('+notation(right)+')';
  if (kind==='power') return '('+notation(left)+')^'+notation(right);
  if (kind==='sum') {
    const sign=splitSign(right);
    return notation(left)+(sign.negative?' − ':' + ')+notation(sign.value);
  }
  const group=part=>part.kind==='sum' ? '('+notation(part)+')' : notation(part);
  return group(left)+' × '+group(right);
}

function randomInteger(min,max) {
  return min+Math.floor(Math.random()*(max-min+1));
}

function withConstant(expression,constant) {
  if (constant===0) return expression;
  return expression+(constant<0?' − ':' + ')+Math.abs(constant);
}

function xTerm(coefficient) {
  return (coefficient===1?'':coefficient===-1?'−':String(coefficient))+'x';
}

const levelOnePatterns = [
  ({x,b}) => [withConstant('x',b),String(x+b)],
  ({x,a}) => [xTerm(a),String(a*x)],
  ({x,a,b}) => [withConstant(xTerm(-a),b),String(-a*x+b)],
  ({x,a,c,b,d}) => [withConstant(xTerm(a),b),withConstant(xTerm(c),d)],
  ({x,a,c,b,d}) => [withConstant(xTerm(-a),b),withConstant(xTerm(c),d-2*a*x)],
  ({x,a,b}) => [a+'('+withConstant('x',b)+')',String(a*(x+b))],
  ({x,a,c,b}) => [a+'('+withConstant('x',b)+')',withConstant(xTerm(c),(a-c)*x+a*b)]
];

const levelTwoPatterns = [
  ({x,a,b}) => [withConstant(xTerm(a),b),String(a*x+b+1)],
  ({x,a,b}) => [a+'('+withConstant('x',b)+')',String(a*(x+b)+1)],
  ({a,c,b}) => [withConstant('x/'+a,b),c+'/'+(a+1)],
  ({a,c,b}) => ['('+withConstant('x',a-b)+')/'+a,c+'/'+(a+1)],
  ({x,a,c,b,d}) => [withConstant(xTerm(a),b),withConstant(xTerm(c),d+1)+' + 1/2'],
  ({a,c,b}) => [withConstant(xTerm(a),b)+' − 1/3',c+'/2'],
  ({a,c,b}) => ['x + '+a+'/'+c,b+'/'+c]
];

const levelThreePatterns = [
  ({x,a,c,b}) => [a+'('+withConstant('x',b)+') + '+c+'('+withConstant('x',-b)+')',
    String((a+c)*x+(a-c)*b)],
  ({x,a,c,b}) => [a+'('+withConstant(c+'('+withConstant('x',b)+')',-b)+')',
    String(a*(c*(x+b)-b))],
  ({x,a,c,b}) => [a+'('+withConstant('x',b)+')',
    withConstant(c+'('+withConstant('x',-b)+')',(a-c)*x+(a+c)*b)],
  ({x,b}) => ['('+withConstant('x',b)+')²',withConstant('x²',2*b*x+b*b)],
  ({x,a,b}) => ['('+withConstant('x',b)+')('+withConstant('x',-b)+')',
    withConstant('x² + '+xTerm(a),-b*b-a*x)],
  ({x,a,c}) => ['('+withConstant('x',a)+')²',
    withConstant('('+withConstant('x',c)+')²',2*(a-c)*x+a*a-c*c)]
];

export function practiceEquations(level=1) {
  const practicePatterns=[levelOnePatterns,levelTwoPatterns,levelThreePatterns][level-1] ?? levelOnePatterns;
  let remaining=[];
  let previousPattern;

  return ()=>{
    if (remaining.length===0) remaining=practicePatterns.slice();
    const available=remaining.filter(pattern=>pattern!==previousPattern);
    const pool=available.length ? available : remaining;
    const pattern=pool[randomInteger(0,pool.length-1)];
    remaining.splice(remaining.indexOf(pattern),1);
    previousPattern=pattern;

    let equation;
    let differenceAtZero;
    do {
      const a=randomInteger(2,7);
      const c=a+randomInteger(1,4);
      const b=randomInteger(1,9)*(randomInteger(0,1)===0?-1:1);
      const x=randomInteger(-8,12);
      const d=(a-c)*x+b;
      equation=pattern({x,a,c,b,d});
      const [left,right]=equation.map(side=>numeric(parse(side),0));
      differenceAtZero=left-right;
    } while (Math.abs(differenceAtZero)<1e-10);
    return randomInteger(0,1)===0 ? equation : equation.reverse();
  };
}
