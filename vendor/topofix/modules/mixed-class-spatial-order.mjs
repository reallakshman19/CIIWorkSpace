// M12 bounded mixed carrier proposal, shares M11 station ordering.
// Never writes native records, resolves class conflicts, or guesses bend radii.
import {spatialOrder} from './same-class-spatial-order.mjs';
export function mixedClassSpatialOrder(inv,{lateral=1,budget=500000}={}){
 return spatialOrder(inv,{lateral,budget,mixed:true});
}
