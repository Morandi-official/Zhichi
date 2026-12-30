import {createRouter,createWebHashHistory} from 'vue-router'
import {bookRoutes} from './bookRouter'
const router=createRouter({history:createWebHashHistory(),routes:[...bookRoutes,{path:'/:rest(.*)*',redirect:'/'}]})
router.afterEach(to=>{if(to.name==='shelf')document.title='书架'})
export default router
