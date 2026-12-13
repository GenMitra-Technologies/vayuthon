import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityFromCount, capacityMessage, publicCapacityMessage, CAPACITY_FULL_MESSAGE, isRegistrationCapacityFailure, registrationLimitError } from '../../shared/registration-capacity.ts';
import { applyConfigToDOM } from '../src/utils/runtime-config.ts';
test('capacity wording uses confirmed counts and never advertises fake selection or negative places',()=>{
 assert.equal(capacityMessage(capacityFromCount(null,10)),'');
 assert.match(capacityMessage(capacityFromCount(150,2)),/150 confirmed squads · 148 places/);
 assert.match(capacityMessage(capacityFromCount(150,151)),/Registration full/);
 assert.equal(capacityFromCount(150,151).remaining,0);
 assert.equal(registrationLimitError(150),null);assert.ok(registrationLimitError(0));
});
test('full capacity directs homepage visitors to the waitlist while registration is open',()=>{
 const elements=new Map();const get=selector=>{if(!elements.has(selector))elements.set(selector,{textContent:'',attributes:{},style:{},setAttribute(k,v){this.attributes[k]=v;},getAttribute(k){return this.attributes[k] ?? null;},removeAttribute(k){delete this.attributes[k];}});return elements.get(selector);};
 const doc={querySelectorAll:selector=>[get(selector)],querySelector:get};
 const links=['reg-cta','final-reg-cta'].map(key=>get(`[data-cfg="${key}"]`));
 for(const link of links)link.setAttribute('href','/dashboard?action=register');
 applyConfigToDOM({success:true,config:{status:'REGISTRATION_OPEN',registrationCapacity:capacityFromCount(63,63)}},doc);
 assert.equal(get('[data-cfg="reg-cta-text"]').textContent,'Join the waitlist');
 for(const link of links){
  assert.equal(link.getAttribute('aria-disabled'),'false');
  assert.equal(link.getAttribute('href'),'/dashboard?action=register');
 }
 assert.equal(get('[data-registration-capacity]').textContent,'Registration full');
 assert.match(capacityMessage(capacityFromCount(63,63)),/63 confirmed squads/);
 applyConfigToDOM({success:true,config:{status:'REGISTRATION_OPEN',registrationCapacity:capacityFromCount(63,59)}},doc);
 assert.equal(get('[data-registration-capacity]').textContent,'Squad places are limited.');
 assert.equal(publicCapacityMessage(capacityFromCount(null,63)),'');
});

test('only actual squad capacity errors switch checkout to the waitlist', () => {
  assert.equal(isRegistrationCapacityFailure({ full: true }), true);
  assert.equal(isRegistrationCapacityFailure({ error: 'Squad capacity has been reached.' }), true);
  assert.equal(isRegistrationCapacityFailure({ error: 'Registration failed', message: `Insert failed: ${CAPACITY_FULL_MESSAGE}` }), true);
  assert.equal(isRegistrationCapacityFailure({ error: CAPACITY_FULL_MESSAGE }), true);
  assert.equal(isRegistrationCapacityFailure({ error: 'This coupon has reached its redemption limit.' }), false);
  assert.equal(isRegistrationCapacityFailure({ error: 'Payment gateway rate limit exceeded.' }), false);
  assert.equal(isRegistrationCapacityFailure({ error: 'Your squad is full.' }), false);
  assert.equal(isRegistrationCapacityFailure({ error: 'Payment confirmation pending successfully.' }), false);
  assert.equal(isRegistrationCapacityFailure(null), false);
});
