import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityFromCount, capacityMessage, registrationLimitError } from '../../shared/registration-capacity.ts';
import { applyConfigToDOM } from '../src/utils/runtime-config.ts';
test('capacity wording uses confirmed counts and never advertises fake selection or negative places',()=>{
 assert.equal(capacityMessage(capacityFromCount(null,10)),'');
 assert.match(capacityMessage(capacityFromCount(150,2)),/150 confirmed squads · 148 places/);
 assert.match(capacityMessage(capacityFromCount(150,151)),/Registration full/);
 assert.equal(capacityFromCount(150,151).remaining,0);
 assert.equal(registrationLimitError(150),null);assert.ok(registrationLimitError(0));
});
test('full capacity disables homepage CTA even while the registration window is open',()=>{
 const elements=new Map();const get=selector=>{if(!elements.has(selector))elements.set(selector,{textContent:'',attributes:{},style:{},setAttribute(k,v){this.attributes[k]=v;},removeAttribute(k){delete this.attributes[k];}});return elements.get(selector);};
 const doc={querySelectorAll:selector=>[get(selector)],querySelector:get};
 applyConfigToDOM({success:true,config:{status:'REGISTRATION_OPEN',registrationCapacity:capacityFromCount(150,150)}},doc);
 assert.equal(get('[data-cfg="reg-cta-text"]').textContent,'Registration Full');
 assert.equal(get('[data-cfg="reg-cta"]').attributes['aria-disabled'],'true');
 assert.match(get('[data-registration-capacity]').textContent,/Registration full/);
});
