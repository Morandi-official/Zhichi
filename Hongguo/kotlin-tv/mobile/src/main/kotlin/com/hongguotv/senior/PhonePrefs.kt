// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.content.Context
import com.hongguotv.core.Series
import com.hongguotv.core.Detail
import org.json.JSONArray
import org.json.JSONObject

data class WatchRecord(val series:Series,val index:Int,val position:Long,val duration:Long,
                       val finished:Boolean,val episodeId:String=""){
    fun json()=series.toJson().put("index",index).put("position",position).put("duration",duration)
        .put("finished",finished).put("episode",episodeId)
    fun resolve(detail:Detail):Int {
        val exact=detail.episodes.indexOf(episodeId)
        return if(exact>=0)exact else index.coerceIn(0,detail.episodes.lastIndex.coerceAtLeast(0))
    }
    companion object {
        fun read(o:JSONObject)=WatchRecord(Series.fromJson(o),o.optInt("index"),o.optLong("position"),
            o.optLong("duration"),o.optBoolean("finished"),o.optString("episode"))
        fun saved(d:Detail,idx:Int,pos:Long,dur:Long,ended:Boolean):WatchRecord {
            val next=ended && idx<d.episodes.lastIndex
            val i=if(next) idx+1 else idx
            return WatchRecord(d.series,i,if(next)0 else pos,if(next)0 else dur,
                ended && !next,d.episodes.getOrNull(i).orEmpty())
        }
    }
}
class PhonePrefs(ctx: Context) {
    private val p=ctx.getSharedPreferences("phone-v1",Context.MODE_PRIVATE)
    var font:Int
        get()=p.getInt("font",1).coerceIn(0,3)
        set(value)=p.edit().putInt("font",value.coerceIn(0,3)).apply()
    var weight:Int
        get()=p.getInt("weight",1).coerceIn(0,2)
        set(value)=p.edit().putInt("weight",value.coerceIn(0,2)).apply()
    var palette:Int
        get()=PhoneStyle.resolvePalette(p.getInt("palette",-1),p.getBoolean("light",true))
        set(value)=setDisplay(font,weight,value)

    /** Store preview choices together only after the user confirms. */
    fun setDisplay(font:Int, weight:Int, palette:Int) {
        val selected=PhoneStyle.resolvePalette(palette,true)
        p.edit().putInt("font",font.coerceIn(0,3)).putInt("weight",weight.coerceIn(0,2))
            .putInt("palette",selected).putBoolean("light",selected!=PhoneStyle.DARK).apply()
    }
    private fun bool(k:String,v:Boolean)=p.edit().putBoolean(k,v).apply()
    var light:Boolean
        get()=palette!=PhoneStyle.DARK
        set(v){palette=if(v) PhoneStyle.WARM else PhoneStyle.DARK}
    var sticky:Boolean
        get()=p.getBoolean("sticky",true)
        set(v)=bool("sticky",v)
    var autoplay:Boolean
        get()=p.getBoolean("auto",true)
        set(v)=bool("auto",v)
    @Volatile private var wifi=p.getBoolean("wifi",true)
    var wifiOnly:Boolean
        get()=wifi
        set(v){wifi=v;bool("wifi",v)}
    var sleepUntil:Long
        get()=p.getLong("stopAt",0)
        set(v)=p.edit().putLong("stopAt",v).apply()
    var pick:Series?
        get()=runCatching{Series.fromJson(JSONObject(p.getString("pick",null)!!))}.getOrNull()
        set(v)=p.edit().putString("pick",v?.toJson()?.toString()).apply()
    private fun objects(key:String):List<JSONObject>{
        val a=runCatching{JSONArray(p.getString(key,"[]"))}.getOrNull() ?:return emptyList()
        return (0 until a.length()).mapNotNull{a.optJSONObject(it)}
    }
    var history=objects("history").map{WatchRecord.read(it)}
        private set
    var favorites=objects("favorites").map{Series.fromJson(it)}
        private set
    fun record(s:Series)=history.find{it.series.id==s.id}
    fun save(d:Detail,i:Int,pos:Long,dur:Long,ended:Boolean){
        val r=WatchRecord.saved(d,i,pos,dur,ended)
        if(history.firstOrNull()==r)return
        history=(listOf(r)+history.filterNot{it.series.id==r.series.id}).take(100)
        p.edit().putString("history",JSONArray(history.map{it.json()}).toString()).apply()
    }
}
