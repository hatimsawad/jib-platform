import test from "node:test";
import assert from "node:assert/strict";
import {getCustomerDeliveryFee,getCourierCompensation} from "./delivery-pricing.js";
test("customer fee boundaries",()=>{assert.equal(getCustomerDeliveryFee(0),12);assert.equal(getCustomerDeliveryFee(5),12);assert.equal(getCustomerDeliveryFee(5.01),22);assert.equal(getCustomerDeliveryFee(13),22);assert.equal(getCustomerDeliveryFee(13.01),30);assert.equal(getCustomerDeliveryFee(20),30);assert.equal(getCustomerDeliveryFee(20.01),50);});
test("courier compensation remains unchanged",()=>{assert.equal(getCourierCompensation(5),10);assert.equal(getCourierCompensation(5.01),20);assert.equal(getCourierCompensation(13),20);assert.equal(getCourierCompensation(13.01),25);});
test("invalid distances are rejected",()=>{for(const d of [-1,NaN,Infinity]){assert.throws(()=>getCustomerDeliveryFee(d),RangeError);assert.throws(()=>getCourierCompensation(d),RangeError);}});
