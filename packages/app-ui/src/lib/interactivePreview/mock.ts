export const MOCK_INTERACTIVE_HTML_PATH = '/mock/interactive-preview.html';
export const MOCK_MISSING_HTML_PATH = '/mock/missing.html';
export const MOCK_CALCULATOR_HTML_PATH = '/mock/calculator.html';
export const MOCK_CALCULATOR_HTML = `<section aria-label="Calculator">
  <h3>Calculator</h3>
  <div class="viz-controls">
    <input class="form-control" style="width:6rem" type="number" step="any" aria-label="First number" id="first" value="2">
    <select class="form-select" aria-label="Operation" id="operation"><option value="add">+</option><option value="subtract">−</option><option value="multiply">×</option></select>
    <input class="form-control" style="width:6rem" type="number" step="any" aria-label="Second number" id="second" value="3">
    <span>=</span><output id="answer" aria-live="polite">5</output>
  </div>
</section><script>
const first=document.getElementById('first'),second=document.getElementById('second'),operation=document.getElementById('operation'),answer=document.getElementById('answer');
function calculate(){
  if(!first.validity.valid||!second.validity.valid||first.value===''||second.value===''){answer.value='—';return;}
  const a=first.valueAsNumber,b=second.valueAsNumber;
  switch(operation.value){case 'add':answer.value=String(a+b);break;case 'subtract':answer.value=String(a-b);break;case 'multiply':answer.value=String(a*b);break;}
}
first.addEventListener('input',calculate);second.addEventListener('input',calculate);operation.addEventListener('change',calculate);
</script>`;
export const MOCK_INTERACTIVE_HTML = `<div id="preview-demo">
  <h3>Interactive HTML</h3>
  <div class="viz-controls"><button class="btn" id="increment">+1</button><output id="count" aria-live="polite">0</output><i data-lucide="circle-play"></i></div>
  <label class="form-label">Size <output id="size">40</output></label><input class="form-range" type="range" min="10" max="100" value="40" id="slider">
  <div class="progress"><div class="progress-bar" id="bar" style="width:40%"></div></div>
  <div class="viz-controls"><button class="btn" id="isolation">Test isolation</button><button class="btn" id="unsupported">Unsupported host action</button></div>
  <button class="btn" id="details">Toggle details</button>
  <div id="extra" hidden><p>Expanded content</p><p>Height follows the page.</p><p>Collapse to remove the extra space.</p></div>
  <p id="result" role="status"></p>
</div><script>
const root=document.getElementById('preview-demo');let count=0;
root.querySelector('#increment').onclick=()=>root.querySelector('#count').value=String(++count);
root.querySelector('#slider').oninput=event=>{root.querySelector('#size').value=event.target.value;root.querySelector('#bar').style.width=event.target.value+'%'};
root.querySelector('#isolation').onclick=()=>{try{void parent.document.body;root.querySelector('#result').textContent='FAIL'}catch{root.querySelector('#result').textContent='PASS: host access blocked'}};
root.querySelector('#unsupported').onclick=()=>window.openai.sendFollowUpMessage({prompt:'must not be sent'});
root.querySelector('#details').onclick=()=>{const extra=root.querySelector('#extra');extra.hidden=!extra.hidden};
</script>`;
