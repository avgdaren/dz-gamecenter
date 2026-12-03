<?php
/* (C) 2026 Carinoasd. Stage 02 「风铃花庭」 deterministic replay verifier: 小蓝.
 *
 * Server-side port of the shipped v14 stage-2 client stack, in the same layering the
 * browser uses (each layer only overrides what it changed):
 *
 *   lib/stage.php            fixed-point player / mob / shot core (corner rule base)
 *   refined-combat-v2        garden schedule, types, Easy boss patterns
 *   refined-intro-v1         +360 tick music intro shift
 *   refined-formation-v4     sideArc squads, extra column rows, mobCap 32
 *   refined-easy-v5          segment names, Easy attack offsets
 *   refined-easy-entry-v6    two second entry grace for the first volley
 *   mob-feedback-v2          per-stage durability table (Easy path, [1,176,540])
 *   garden-original-patterns-v1  Easy boss fires off the music chart pulses
 *   difficulty-normal-v1     Normal schedule/attacks and its own boss choreography
 *   difficulty-hard-v1       Hard schedule/attacks and chart-driven Hard choreography
 *   elite-stay-v12           guardian +180 life, hit invulnerability 276
 *   player-recovery-v12      death/return/protection lifecycle
 *   feedback-flow-v12        wraps the flow (elite + recovery, death tail)
 *   flow-v1                  two-stage campaign hand-off, stage 2 sub-score
 *
 * The verifier replays one stage-2 run for Easy / Normal / Hard that starts from the
 * resources stage 1 settled (lives/bombs/power + carried invulnerability/cooldown
 * offsets), and returns ok/score/minms/status/snapshot. The difficulty is taken from
 * the submitted rule id, so a replay cannot be re-labelled as another difficulty.
 * It never reads or writes Discuz state.
 *
 * Numeric contract: every integer path is identical to the JavaScript; the only
 * floating point is the pattern landing checks, the sight-direction dots and the
 * event origins, all of which use the same operation order as the client.
 */
if(!defined('DANMAKU_P0_LOCAL') || (!defined('IN_DISCUZ') && PHP_SAPI !== 'cli')){http_response_code(404);exit;}
require_once __DIR__.'/lib/stage.php';

/* ---------------------------------------------------------------- rule builder */

final class DanmakuStage02Rules {
    public const SIM_RULE='danmaku-stage02-easy-refined-v6';
    /** Per-difficulty rule ids: session level (feedback-flow-v12) and sim level. */
    public const SESSION_RULES=[
        'easy'=>'danmaku-campaign-easy-v6',
        'normal'=>'danmaku-campaign-normal-v3',
        'hard'=>'danmaku-campaign-hard-v3',
    ];
    public const SIM_RULES=[
        'easy'=>'danmaku-stage02-easy-refined-v6',
        'normal'=>'danmaku-stage02-normal-v1',
        'hard'=>'danmaku-stage02-hard-v1',
    ];
    public const DIFFICULTIES=['easy','normal','hard'];
    public const STAGE_BASE_RULE='danmaku-stage01-r9';
    public const ENTRY_GRACE=120;
    public const INTRO_DELAY=360;
    public const PRELUDE_TICKS=5760;
    public const ELITE_EXTRA=180;
    public const OPENING_TICKS=390;
    public const TRANSITION_TICKS=120;
    public const ENDING_TICKS=100;
    /** flow-v1.Session.enterSecond() pays this many ticks before stage 2 accepts input. */
    public const HANDOFF_TICKS=100;
    public const RECOVERY_DELAY=36;
    public const RECOVERY_PROTECT=240;
    public const RECOVERY_CLEAR=72;
    public const Q=64;
    /** mob-feedback-v2.js HP table indexed by stage number - 1. */
    public const MOB_HP=[1,176,540];

    /** @var array|null */
    private static $base=null;
    /** @var array|null */
    private static $configured=null;

    public static function base(): array {
        if(self::$base===null){
            $path=__DIR__.'/lib/rules.json';
            $raw=file_get_contents($path);
            if($raw===false)throw new RuntimeException('无法读取 rules.json');
            self::$base=json_decode($raw,true,512,JSON_THROW_ON_ERROR);
            if(!is_array(self::$base))throw new RuntimeException('rules.json 不是对象');
        }
        return self::$base;
    }

    /** Effective stage-2 rules after the whole configure() chain. */
    public static function configure(?array $base=null): array {
        if($base===null){
            if(self::$configured!==null)return self::$configured;
            self::$configured=self::build(self::base());
            return self::$configured;
        }
        return self::build($base);
    }

    /** elite-stay-v12.rules(): stage 2 only. */
    public static function elite(array $rules,int $number=2): array {
        if($number!==2)throw new RuntimeException('本校验器只覆盖第二关');
        if(isset($rules['feedbackV12'])&&($rules['feedbackV12']['stage']??null)===$number)return $rules;
        $types=$rules['stage01']['types'];
        foreach($types as $i=>$type)if($i===2)$types[$i]['life']=$type['life']+self::ELITE_EXTRA;
        $rules['feedbackV12']=['stage'=>$number,'eliteExtraTicks'=>self::ELITE_EXTRA];
        $rules['player']['hitInvulnerabilityTicks']=276;
        $rules['stage01']['types']=$types;
        return $rules;
    }

    private static function jsRound(float $value): int {return (int)floor($value+0.5);}

    /** Map a submitted rule id (either level) back to its difficulty. */
    public static function difficultyOf($rule): ?string {
        foreach(self::DIFFICULTIES as $difficulty){
            if($rule===self::SESSION_RULES[$difficulty]||$rule===self::SIM_RULES[$difficulty])return $difficulty;
        }
        return null;
    }

    /**
     * difficulties-v10.configure(base, id) for Normal/Hard.
     *
     * The candidate starts from the *effective* Easy corridor rule set (so the shared
     * five-level player core is in place), pins the per-stage durability table and then
     * lets the difficulty module rewrite schedule, mob stats and boss HP.
     */
    public static function difficultyRules(array $base,string $difficulty): array {
        if($difficulty==='easy')return self::configure($base);
        if(!in_array($difficulty,self::DIFFICULTIES,true))throw new RuntimeException('未知的关卡难度');
        $rules=DanmakuStage01Sim::effectiveRules(self::configure($base),DanmakuStage01::CORNER_RULE);
        foreach($rules['stage01']['types'] as $i=>$type)$rules['stage01']['types'][$i]['hp']=self::MOB_HP[$i];
        return $difficulty==='normal'?self::normalConfigure($rules):self::hardConfigure($rules);
    }

    /** difficulty-normal-v1.configure() */
    private static function normalConfigure(array $rules): array {
        if(($rules['stage02NormalV1']??false)===true)return $rules;
        $rows=[];
        $lastId=0;
        foreach($rules['stage01']['schedule'] as $row){
            $rows[]=$row;
            $lastId=max($lastId,$row['id']);
        }
        // Escorts share the guard's pressure window; recovery intervals and P/B supply remain.
        foreach([38.5,76] as $sec)foreach([96,384] as $x){
            $rows[]=['id'=>++$lastId,'type'=>1,'at'=>self::jsRound($sec*60),'x'=>$x*self::Q,
                'mirror'=>false,'reward'=>0,'route'=>'hold'];
        }
        $rows=self::sortSchedule($rows);
        $attacks=[
            [['at'=>96,'warning'=>66,'aimed'=>false,'capture'=>false,'offsets'=>[-24,-12,0,12,24]],
             ['at'=>168,'warning'=>138,'aimed'=>true,'capture'=>true,'offsets'=>[-12,0,12]]],
            [['at'=>90,'warning'=>54,'aimed'=>false,'capture'=>false,'offsets'=>[-32,-16,0,16,32]],
             ['at'=>156,'warning'=>120,'aimed'=>true,'capture'=>true,'offsets'=>[-12,0,12]],
             ['at'=>222,'warning'=>186,'aimed'=>false,'capture'=>false,'offsets'=>[-42,-21,0,21,42]]],
            [['at'=>108,'warning'=>72,'aimed'=>false,'capture'=>false,'offsets'=>[-54,-36,-18,0,18,36,54]],
             ['at'=>216,'warning'=>180,'aimed'=>true,'capture'=>true,'offsets'=>[-24,-12,0,12,24]],
             ['at'=>324,'warning'=>288,'aimed'=>false,'capture'=>false,'offsets'=>[-64,-48,-32,-16,0,16,32,48,64]],
             ['at'=>432,'warning'=>396,'aimed'=>true,'capture'=>true,'offsets'=>[-24,-12,0,12,24]]],
        ];
        $hp=[1,192,600];$speed=[156,172,148];
        foreach($rules['stage01']['types'] as $i=>$type){
            $type['hp']=$hp[$i];$type['speedQ']=$speed[$i];$type['attacks']=$attacks[$i];
            $rules['stage01']['types'][$i]=$type;
        }
        $rules['stage01']['schedule']=$rows;
        $rules['boss']['phaseHP']=[6000,6600,7200];
        $rules['stage02NormalV1']=true;
        return $rules;
    }

    /** difficulty-hard-v1.configure() */
    private static function hardConfigure(array $rules): array {
        $rows=[];
        foreach($rules['stage01']['schedule'] as $row){
            $next=$row;
            // Offset the two callers, then let each guard cover a different bank.
            if($next['type']===1&&$next['x']>240*self::Q)$next['at']=$next['at']+36;
            if($next['type']===2)$next['x']=($next['at']<3000?160:320)*self::Q;
            $rows[]=$next;
        }
        $id=2000;
        $side=static function(float $sec,bool $mirror) use (&$rows,&$id): void {
            for($lane=0;$lane<3;$lane++){
                $rows[]=['id'=>++$id,'type'=>0,'at'=>self::jsRound($sec*60),'x'=>($mirror?416:64)*self::Q,
                    'mirror'=>$mirror,'reward'=>0,'route'=>'sideArc','lane'=>$lane];
            }
        };
        $side(17.4,false);$side(18,true);$side(68.2,true);$side(68.8,false);
        foreach([72,140,208,272,340,408] as $i=>$x){
            $rows[]=['id'=>++$id,'type'=>0,'at'=>2232+($i%2)*18,'x'=>$x*self::Q,
                'mirror'=>false,'reward'=>0,'route'=>'column','lane'=>0];
        }
        foreach([144,336] as $i=>$x){
            $rows[]=['id'=>++$id,'type'=>1,'at'=>4560+$i*36,'x'=>$x*self::Q,
                'mirror'=>false,'reward'=>0,'route'=>'hold','lane'=>0];
        }
        $rows=self::sortSchedule($rows);
        $attack=static function(int $at,bool $aimed,array $offsets,int $warning=36): array {
            return ['at'=>$at,'warning'=>$at-$warning,'aimed'=>$aimed,'capture'=>$aimed,'offsets'=>$offsets];
        };
        $attacks=[
            [$attack(78,true,[-24,-12,0,12,24]),$attack(168,false,[-42,-21,0,21,42])],
            [$attack(84,true,[-12,0,12]),$attack(150,false,[-42,-21,0,21,42]),$attack(222,true,[-12,0,12])],
            [$attack(108,false,[-60,-40,-20,0,20,40,60]),$attack(204,true,[-20,-10,0,10,20]),
             $attack(300,false,[-70,-50,-30,-10,10,30,50,70]),$attack(396,true,[-20,-10,0,10,20])],
        ];
        $hp=[1,208,600];$speed=[160,168,148];
        foreach($rules['stage01']['types'] as $i=>$type){
            $type['hp']=$hp[$i];$type['speedQ']=$speed[$i];$type['attacks']=$attacks[$i];
            $rules['stage01']['types'][$i]=$type;
        }
        $rules['stage01']['schedule']=$rows;
        $rules['stage01']['mobCap']=32;
        $rules['stage01']['enemyCap']=320;
        $rules['boss']['phaseHP']=[6300,6900,7500];
        return $rules;
    }

    private static function build(array $base): array {
        $rules=$base;
        // refined-combat-v2.configure()
        $rules['stage01']['preludeTicks']=5400;
        $rules['stage01']['gatherTick']=5040;
        $rules['stage01']['maxTicks']=19000;
        $rules['stage01']['schedule']=self::combatSchedule();
        $rules['stage01']['segments']=self::combatSegments();
        $rules['stage01']['mobCap']=24;
        $rules['stage01']['enemyCap']=192;
        $rules['stage01']['types']=self::combatTypes($base);
        $rules['collect08']['extraPowerIds']=[];
        $rules['boss']['phaseHP']=[5700,6300,6900];
        // refined-intro-v1.shiftRules()
        $rules['stage01']['schedule']=self::shiftSchedule($rules['stage01']['schedule']);
        $rules['stage01']['segments']=self::introSegments();
        $rules['stage01']['preludeTicks']=5400+self::INTRO_DELAY;
        $rules['stage01']['gatherTick']=5040+self::INTRO_DELAY;
        $rules['stage01']['maxTicks']=19000+self::INTRO_DELAY;
        // refined-formation-v4.rules()
        $rules['stage01']['schedule']=self::formationSchedule($rules['stage01']['schedule']);
        $rules['stage01']['mobCap']=32;
        $rules['stage01']['enemyCap']=256;
        // refined-easy-v5.rules()
        $rules['stage01']['segments']=self::easySegments($rules['stage01']['segments']);
        $rules['stage01']['types']=self::easyTypes($rules['stage01']['types']);
        // refined-easy-entry-v6.rules()
        $rules['stage01']['types']=self::entryGraceTypes($rules['stage01']['types']);
        // mob-feedback-v2.rules(): the campaign Session pins per-stage durability after
        // configure, so stage 2 fights the shared [1,176,540] health table.
        $stageHp=self::MOB_HP;
        foreach($rules['stage01']['types'] as $i=>$type)$rules['stage01']['types'][$i]['hp']=$stageHp[$i];
        return $rules;
    }

    private static function sortSchedule(array $rows): array {
        usort($rows,static function(array $a,array $b): int {
            if($a['at']!==$b['at'])return $a['at']<=>$b['at'];
            return $a['id']<=>$b['id'];
        });
        return $rows;
    }

    private static function combatSchedule(): array {
        $rows=[];$id=200;
        $team=static function(float $sec,bool $mirror,int $n,int $reward) use (&$rows,&$id): void {
            for($i=0;$i<$n;$i++)$rows[]=['id'=>++$id,'type'=>0,'at'=>self::jsRound($sec*60)+$i*18,
                'x'=>($mirror?416:64)*self::Q,'mirror'=>$mirror,'reward'=>$i===$n-1?$reward:0,'route'=>'sweep'];
        };
        $caster=static function(float $sec,int $x,int $reward,int $type=1) use (&$rows,&$id): void {
            $rows[]=['id'=>++$id,'type'=>$type,'at'=>self::jsRound($sec*60),'x'=>$x*self::Q,
                'mirror'=>false,'reward'=>$reward,'route'=>'hold'];
        };
        $columns=static function(float $sec) use (&$rows,&$id): void {
            for($row=0;$row<2;$row++)foreach([120,240,360] as $i=>$x){
                $rows[]=['id'=>++$id,'type'=>0,'at'=>self::jsRound($sec*60)+$row*36,'x'=>$x*self::Q,
                    'mirror'=>$i===2,'reward'=>$i===1?1:0,'route'=>'column'];
            }
        };
        $team(2,false,5,2);$team(4,true,5,2);$caster(6.5,128,1);$caster(6.5,352,1);$columns(9);$caster(13,240,2);
        $team(21,false,5,1);$team(23,true,5,1);$caster(25,128,1);$caster(25,352,1);$columns(26);$caster(30,240,3,2);
        $team(33,false,5,1);$team(35,true,5,1);
        foreach([96,240,384] as $x)$caster(42,$x,1);
        $columns(43);$team(46,false,4,1);$team(46.6,true,4,1);
        $team(54,false,5,1);$team(56,true,5,1);$caster(58.5,128,1);$caster(58.5,352,1);$columns(60.5);$caster(64.5,240,3,2);
        $team(67,false,5,1);$team(69,true,5,1);$caster(73,128,1);$caster(73,352,1);$columns(77.5);
        return self::sortSchedule($rows);
    }

    private static function combatSegments(): array {
        return [
            ['at'=>0,'name'=>'花庭入口'],['at'=>120,'name'=>'双翼风队'],['at'=>390,'name'=>'庭间列阵'],
            ['at'=>1080,'name'=>'拾取与整备'],['at'=>1260,'name'=>'风侍合流'],['at'=>1800,'name'=>'花铃与双翼'],
            ['at'=>2280,'name'=>'短暂喘息'],['at'=>2520,'name'=>'三庭交唱'],['at'=>3060,'name'=>'回收与整备'],
            ['at'=>3240,'name'=>'庭门合奏'],['at'=>4380,'name'=>'列阵收束'],['at'=>5040,'name'=>'终场拾取'],
        ];
    }

    private static function combatTypes(array $base): array {
        $attacks=[
            [['at'=>60,'warning'=>30,'aimed'=>false,'capture'=>false,'offsets'=>[-18,0,18]],
             ['at'=>132,'warning'=>102,'aimed'=>false,'capture'=>false,'offsets'=>[-18,0,18]]],
            [['at'=>66,'warning'=>30,'aimed'=>true,'capture'=>true,'offsets'=>[-16,0,16]],
             ['at'=>156,'warning'=>120,'aimed'=>true,'capture'=>true,'offsets'=>[-28,-14,0,14,28]]],
            [['at'=>120,'warning'=>84,'aimed'=>false,'capture'=>false,'offsets'=>[-44,-22,0,22,44]],
             ['at'=>228,'warning'=>192,'aimed'=>true,'capture'=>true,'offsets'=>[-18,0,18]],
             ['at'=>336,'warning'=>300,'aimed'=>false,'capture'=>false,'offsets'=>[-66,-44,-22,0,22,44,66]],
             ['at'=>444,'warning'=>408,'aimed'=>true,'capture'=>true,'offsets'=>[-18,0,18]]],
        ];
        $names=['风庭精灵','司铃风侍','花铃守卫'];
        $hp=[32,128,420];
        $life=[330,300,600];
        $speed=[140,152,132];
        $types=[];
        foreach($base['stage01']['types'] as $i=>$type){
            $type['name']=$names[$i];
            $type['hp']=$hp[$i];
            $type['life']=$life[$i];
            $type['speedQ']=$speed[$i];
            $type['bulletRadius']=$i===2?4:3;
            $type['ttl']=$i===2?300:280;
            $type['attacks']=$attacks[$i];
            $types[$i]=$type;
        }
        return $types;
    }

    private static function shiftSchedule(array $rows): array {
        foreach($rows as $i=>$row)$rows[$i]['at']=$row['at']+self::INTRO_DELAY;
        return $rows;
    }

    private static function introSegments(): array {
        $segments=[['at'=>0,'name'=>'花庭前奏']];
        foreach(self::combatSegments() as $segment){
            $segment['at']=$segment['at']+self::INTRO_DELAY;
            $segments[]=$segment;
        }
        return $segments;
    }

    private static function formationSchedule(array $rows): array {
        $out=$rows;
        foreach([false,true] as $mirror){
            $last=-999;$start=0;$count=0;
            foreach($out as $i=>$row){
                if($row['type']!==0||$row['route']!=='sweep'||$row['mirror']!==$mirror)continue;
                $at=$row['at'];
                if($at-$last!==18){$start=$at;$count=0;}
                $last=$at;
                $out[$i]['at']=$start+intdiv($count,3)*36;
                $out[$i]['route']='sideArc';
                $out[$i]['lane']=$count%3;
                $count++;
            }
        }
        $id=900;
        foreach([9.6,49.5,72.5] as $sec)foreach([64,134,204,276,346,416] as $x){
            $out[]=['id'=>++$id,'type'=>0,'at'=>self::jsRound($sec*60),'x'=>$x*self::Q,
                'mirror'=>false,'reward'=>0,'route'=>'column','lane'=>0];
        }
        return self::sortSchedule($out);
    }

    private static function easySegments(array $segments): array {
        foreach($segments as $i=>$segment)if($segment['at']===0)$segments[$i]['name']='花庭入场';
        return $segments;
    }

    private static function easyTypes(array $types): array {
        foreach($types as $i=>$type){
            foreach($type['attacks'] as $j=>$attack){
                $offsets=$attack['offsets'];
                if($i===0)$offsets=[-18,18];
                elseif($i===1&&$j===1)$offsets=[-28,0,28];
                elseif($i===2&&$j===2)$offsets=[-66,-33,0,33,66];
                $types[$i]['attacks'][$j]['offsets']=$offsets;
            }
        }
        return $types;
    }

    private static function entryGraceTypes(array $types): array {
        foreach($types as $i=>$type){
            $delay=$type['attacks']?max(0,self::ENTRY_GRACE-$type['attacks'][0]['at']):0;
            foreach($type['attacks'] as $j=>$attack){
                $types[$i]['attacks'][$j]['at']=$attack['at']+$delay;
                $types[$i]['attacks'][$j]['warning']=$attack['warning']+$delay;
            }
        }
        return $types;
    }

    /**
     * Coarse ceiling for the submitted sub-total. The real gate is the recomputed
     * score; this only rejects absurd payloads before replaying them.
     */
    public static function scoreLimit(array $rules): int {
        $schedule=$rules['stage01']['schedule'];
        $types=$rules['stage01']['types'];
        $mobScore=0;$pointItems=0;$powerUnits=0;$bombTokens=0;
        $bombType=$rules['stage01']['bomb']['rewardType'];
        foreach($schedule as $mob){
            $mobScore+=$types[$mob['type']]['killScore'];
            if($mob['reward']===0)$pointItems++;
            $powerUnits+=$mob['reward'];
            if($mob['type']===$bombType)$bombTokens++;
        }
        return 3*$rules['score']['phaseBreak']
            +array_sum($rules['boss']['phaseHP'])
            +$rules['score']['grazeBulletCap']*$rules['score']['grazePerBullet']
            +$mobScore
            +$pointItems*$rules['collect08']['pointValue']
            +$powerUnits*$rules['stage01']['growth']['overflowPerUnit']
            +$bombTokens*$rules['stage01']['bomb']['overflowScore'];
    }
}

/* ------------------------------------------------------------- garden simulation */

class DanmakuStage02Sim extends DanmakuStage01Sim {
    public bool $shooting=true;
    public int $musicTick=0;
    public int $hpMax=0;
    public int $lastCast=-999;
    public bool $testInvincible=false;
    public bool $recoveryPrepared=false;
    public $recovery=null;
    public ?int $windGate=null;
    public string $difficulty='easy';
    public $hardBellLock=null;

    public function __construct(array $base,int $index,array $options=[]){
        parent::__construct(DanmakuStage02Rules::configure($base),$index,false,DanmakuStage01::CORNER_RULE);
        $this->rule=DanmakuStage02Rules::SIM_RULE;
        $this->choreographyMode=true;
        $this->musicTick=0;
        $this->shooting=$options['shooting']??true;
        $this->player['power']=$options['power']??16;
        $this->hpMax=$index<0?0:$this->rules['boss']['phaseHP'][$index];
        $this->hp=$this->hpMax;
        $this->stats['castMobs']=0;
        $this->stats['gardenPhasePower']=0;
    }

    /** difficulties-v10.adopt(): swap in the difficulty rule set and re-arm the boss. */
    public function adoptDifficulty(string $difficulty,array $rules): void {
        $this->difficulty=$difficulty;
        $this->rule=DanmakuStage02Rules::SIM_RULES[$difficulty];
        $this->rules=$rules;
        $this->hpMax=$this->index<0?0:$rules['boss']['phaseHP'][$this->index];
        $this->hp=$this->hpMax;
    }

    public static function sine(array $rules,int $age,int $period,int $amplitude): int {
        $n=intdiv($age*512,$period)%512;
        return intdiv($rules['directionVectors'][$n][1]*$amplitude*DanmakuStage02Rules::Q,1024);
    }

    /** refined-combat-v2.position() */
    public static function combatPosition(array $rules,array $mob,int $age): array {
        $side=$mob['mirror']?-1:1;
        $x=$mob['baseX'];
        if($mob['type']===0){
            $x+=($mob['route']??'')==='column'
                ?self::sine($rules,$age,240,18)
                :$side*($age*40+self::sine($rules,$age,330,18));
            $y=-32*DanmakuStage02Rules::Q+$age*136;
        }elseif($mob['type']===1){
            $x+=self::sine($rules,$age,240,12);
            $y=$age<80?-40*DanmakuStage02Rules::Q+$age*128:($age<=240?120*DanmakuStage02Rules::Q:120*DanmakuStage02Rules::Q-($age-240)*192);
        }else{
            $x+=self::sine($rules,$age,480,18);
            $y=$age<100?-48*DanmakuStage02Rules::Q+$age*120:($age<=480?139*DanmakuStage02Rules::Q:139*DanmakuStage02Rules::Q-($age-480)*128);
        }
        return ['x'=>max(16*DanmakuStage02Rules::Q,min(464*DanmakuStage02Rules::Q,$x)),'y'=>$y];
    }

    /** refined-formation-v4.position() */
    public function gardenPosition(array $mob,int $age): array {
        if(($mob['route']??'')==='sideArc'){
            $distance=$age<30?$age*256:30*256+($age-30)*144;
            return [
                'x'=>$mob['mirror']?504*DanmakuStage02Rules::Q-$distance:-24*DanmakuStage02Rules::Q+$distance,
                'y'=>(96+($mob['lane']??0)*44)*DanmakuStage02Rules::Q+$age*50,
            ];
        }
        return self::combatPosition($this->rules,$mob,$age);
    }

    /** elite-stay-v12.position(): the guardian holds its high hover for +180 ticks. */
    public function elitePosition(array $mob,int $age): array {
        $point=$this->gardenPosition($mob,$age);
        if($mob['type']===2&&$age>480){
            $at=$age<=480+DanmakuStage02Rules::ELITE_EXTRA?480:$age-DanmakuStage02Rules::ELITE_EXTRA;
            $point['y']=$this->gardenPosition($mob,$at)['y'];
        }
        return $point;
    }

    /** refined-combat-v2.mobAttacks(): sideArc sprites only show their entry volley. */
    public function mobAttacks(array $mob): array {
        $rows=$this->rules['stage01']['types'][$mob['type']]['attacks'];
        return $mob['type']===0&&($mob['route']??'')!=='column'?array_slice($rows,0,1):$rows;
    }

    public function spawn(int $x,int $y,int $angle,int $speed,int $radius,int $ttl=480,int $kind=3): void {
        if($this->index<0&&$kind<3)$kind=[22,23,24][$kind];
        parent::spawn($x,$y,(int)floor($angle+0.5),$speed,$radius,$ttl,$kind);
        $this->lastCast=$this->tick;
    }

    /** refined-combat-v2's off-body garden emitter (72 unit no-spawn bubble). */
    public function emit(int $x,int $y,int $angle,int $speed,int $radius,int $ttl,int $kind,
                         int $turn=0,int $changeAge=0,int $nextSpeed=0): ?array {
        $dx=$x-$this->player['x'];$dy=$y-$this->player['y'];
        if($dx*$dx+$dy*$dy<(72*DanmakuStage02Rules::Q)*(72*DanmakuStage02Rules::Q))return null;
        $this->spawn($x,$y,$angle,$speed,$radius,$ttl,$kind);
        $slot=count($this->enemies)-1;
        if($turn||$changeAge){
            $rounded=(int)floor($angle+0.5);
            $this->enemies[$slot][10]=[(($rounded*256)%131072+131072)%131072,$speed,$turn,0,
                $changeAge?$changeAge:-1,1,0,$nextSpeed?$nextSpeed:$speed,0,0,0];
        }
        return $this->enemies[$slot];
    }

    public function fire(array $input): void {
        if($this->recovery!==null&&($this->recovery['terminal']||$this->recovery['age']<DanmakuStage02Rules::RECOVERY_DELAY))return;
        if(!$this->shooting)return;
        parent::fire($input);
    }

    public function pattern(): void {
        if($this->index<0){$this->gardenMobs();return;}
        if($this->difficulty==='normal')$this->normalPattern();
        elseif($this->difficulty==='hard')$this->hardPattern();
        else $this->gardenBossPattern();
    }

    public function step(array $input,bool $validated=false): string {
        if(!$validated)parent::validateInput($input,$this->rules);
        if($this->index>=0)$this->musicTick++;
        return parent::step($input,true);
    }

    public function snapshot(): array {
        $result=parent::snapshot();
        $result['rule']=$this->rule;
        $result['musicTick']=$this->musicTick;
        $result['routes']=[];
        $result['lanes']=[];
        foreach($this->mobs as $mob){
            $result['routes'][]=[$mob['id'],$mob['route']];
            $result['lanes'][]=[$mob['id'],$mob['lane']??0];
        }
        $result['recovery']=$this->recovery===null?null:$this->recovery;
        if($this->difficulty!=='easy'){
            $result['difficulty']=$this->difficulty;
            if($this->hardBellLock!==null)$result['hardBellLock']=$this->hardBellLock;
        }
        return $result;
    }

    /** elite-stay-v12.mobs(): the corridor formations for stage 2. */
    private function gardenMobs(): void {
        $config=$this->rules['stage01'];$types=$config['types'];$tick=$this->tick;
        while($this->cursor<count($config['schedule'])&&$config['schedule'][$this->cursor]['at']<=$tick){
            $birth=$config['schedule'][$this->cursor++];
            $mob=['id'=>$birth['id'],'type'=>$birth['type'],'born'=>$birth['at'],'baseX'=>$birth['x'],
                'mirror'=>$birth['mirror'],'reward'=>$birth['reward'],'route'=>$birth['route'],'lane'=>$birth['lane']??0,
                'hp'=>$types[$birth['type']]['hp'],'aim'=>128,'warningUntil'=>0,'warningKind'=>0];
            $point=$this->gardenPosition($mob,0);
            $mob['x']=$point['x'];$mob['y']=$point['y'];$mob['px']=$mob['x'];$mob['py']=$mob['y'];
            $this->mobs[]=$mob;$this->stats['mobSpawned']++;
        }
        $keep=[];
        foreach($this->mobs as $mob){
            $age=$tick-$mob['born'];
            $life=$mob['route']==='sideArc'?240:$types[$mob['type']]['life'];
            if($mob['hp']<=0||$age>=$life)continue;
            if($mob['route']==='sideArc'&&$age>=30&&($mob['x']<-32*DanmakuStage02Rules::Q||$mob['x']>512*DanmakuStage02Rules::Q))continue;
            $keep[]=$mob;
        }
        $this->mobs=$keep;
        $this->stats['mobPeak']=max($this->stats['mobPeak'],count($keep));
        if(count($keep)>$config['mobCap'])throw new RuntimeException('花庭齐阵超过上限');
        foreach($this->mobs as $i=>$mob){
            $age=$tick-$mob['born'];$type=$types[$mob['type']];
            $this->mobs[$i]['px']=$mob['x'];$this->mobs[$i]['py']=$mob['y'];
            $point=$this->elitePosition($mob,$age);
            $this->mobs[$i]['x']=$point['x'];$this->mobs[$i]['y']=$point['y'];
            foreach($this->mobAttacks($mob) as $attack){
                if($age===$attack['warning']){
                    if($attack['capture'])$this->capture($this->mobs[$i]);
                    $this->mobs[$i]['warningUntil']=$tick+$attack['at']-$attack['warning'];
                    $this->mobs[$i]['warningKind']=$attack['aimed']?1:2;
                }
                if($age===$attack['at']){
                    if(!isset($this->mobs[$i]['cast']))$this->stats['castMobs']++;
                    $this->mobs[$i]['cast']=$tick;
                    foreach($attack['offsets'] as $offset){
                        $this->spawn($this->mobs[$i]['x'],$this->mobs[$i]['y'],
                            ($attack['aimed']?$this->mobs[$i]['aim']:128)+$offset,
                            $type['speedQ'],$type['bulletRadius'],$type['ttl'],$mob['type']);
                    }
                }
            }
        }
    }

    public function capture(array &$mob): void {
        $dx=$this->player['x']-$mob['x'];$dy=$this->player['y']-$mob['y'];$best=PHP_INT_MIN;$angle=128;
        foreach($this->rules['directionVectors'] as $i=>$vector){
            $dot=$dx*$vector[0]+$dy*$vector[1];
            if($dot>$best){$best=$dot;$angle=$i;}
        }
        $mob['aim']=$angle;
    }

    private static function cycle(int $index,int $tick): array {
        $length=[360,420,480][$index];
        return ['q'=>1+($tick-1)%$length,'c'=>intdiv($tick-1,$length),'length'=>$length];
    }

    /** The stage-2 boss clock is chart driven; this is the shipped pulse table. */
    private static function bossPulses(): array {
        static $table=null;
        if($table===null)$table=[
        // CampaignData.garden.chart.tracks.boss.pulses (298 pulses).
        [30,0,0],[76,1,0],[120,2,0],[163,3,0],[209,4,0],[250,5,0],
        [301,6,0],[345,7,0],[389,8,0],[440,9,0],[475,10,0],[521,11,0],
        [569,12,0],[613,13,0],[660,14,0],[706,15,0],[747,16,1],[800,17,1],
        [838,18,1],[886,19,1],[932,20,1],[972,21,0],[1015,22,0],[1064,23,0],
        [1105,24,0],[1159,25,0],[1202,26,1],[1250,27,1],[1293,28,1],[1336,29,1],
        [1379,30,1],[1423,31,1],[1465,32,1],[1519,33,1],[1556,34,1],[1609,35,1],
        [1651,36,1],[1693,37,1],[1744,38,1],[1787,39,1],[1829,40,1],[1872,41,1],
        [1915,42,1],[1961,43,1],[2014,44,1],[2057,45,1],[2099,46,1],[2150,47,1],
        [2193,48,1],[2231,49,1],[2285,50,1],[2322,51,1],[2365,52,1],[2419,53,1],
        [2458,54,1],[2505,55,1],[2549,56,1],[2591,57,1],[2644,58,1],[2686,59,1],
        [2729,60,1],[2773,61,1],[2815,62,1],[2869,63,1],[2915,64,1],[2954,65,1],
        [2997,66,1],[3050,67,1],[3093,68,1],[3136,69,1],[3179,70,1],[3221,71,1],
        [3265,72,1],[3318,73,1],[3359,74,1],[3410,75,1],[3450,76,1],[3497,77,1],
        [3538,78,1],[3581,79,1],[3634,80,1],[3671,81,1],[3715,82,1],[3765,83,1],
        [3815,84,1],[3860,85,1],[3903,86,1],[3950,87,1],[3989,88,1],[4037,89,1],
        [4079,90,1],[4125,91,1],[4175,92,1],[4219,93,1],[4262,94,1],[4305,95,1],
        [4351,96,1],[4390,97,1],[4443,98,1],[4485,99,1],[4529,100,1],[4573,101,1],
        [4615,102,1],[4661,103,1],[4714,104,1],[4750,105,1],[4803,106,1],[4850,107,1],
        [4893,108,1],[4936,109,1],[4979,110,1],[5021,111,1],[5065,112,1],[5120,113,1],
        [5165,114,1],[5204,115,1],[5247,116,1],[5301,117,2],[5344,118,2],[5386,119,2],
        [5429,120,2],[5472,121,2],[5515,122,2],[5568,123,2],[5614,124,2],[5660,125,2],
        [5702,126,2],[5750,127,2],[5793,128,1],[5836,129,1],[5879,130,1],[5927,131,1],
        [5969,132,1],[6011,133,0],[6061,134,0],[6107,135,0],[6151,136,0],[6200,137,0],
        [6244,138,1],[6286,139,1],[6329,140,1],[6372,141,1],[6415,142,1],[6471,143,1],
        [6512,144,1],[6554,145,1],[6602,146,1],[6650,147,1],[6693,148,1],[6736,149,1],
        [6779,150,1],[6822,151,1],[6865,152,1],[6920,153,1],[6961,154,2],[7006,155,2],
        [7049,156,2],[7095,157,2],[7135,158,2],[7187,159,2],[7229,160,1],[7271,161,1],
        [7325,162,1],[7359,163,1],[7412,164,1],[7454,165,1],[7496,166,1],[7542,167,1],
        [7594,168,1],[7636,169,1],[7676,170,1],[7730,171,1],[7774,172,1],[7815,173,1],
        [7860,174,1],[7903,175,1],[7952,176,1],[7990,177,1],[8035,178,1],[8087,179,1],
        [8129,180,1],[8171,181,2],[8215,182,2],[8269,183,2],[8316,184,2],[8354,185,2],
        [8397,186,2],[8450,187,2],[8494,188,2],[8536,189,2],[8579,190,2],[8622,191,2],
        [8665,192,1],[8716,193,1],[8762,194,1],[8804,195,1],[8848,196,1],[8901,197,1],
        [8943,198,1],[8987,199,1],[9029,200,1],[9071,201,1],[9115,202,1],[9169,203,1],
        [9210,204,1],[9255,205,1],[9297,206,1],[9341,207,1],[9393,208,1],[9436,209,1],
        [9479,210,1],[9522,211,1],[9565,212,1],[9618,213,1],[9661,214,1],[9704,215,1],
        [9754,216,1],[9794,217,1],[9844,218,1],[9889,219,1],[9929,220,1],[9972,221,1],
        [10025,222,1],[10069,223,1],[10111,224,1],[10154,225,1],[10200,226,1],[10250,227,1],
        [10293,228,1],[10337,229,1],[10379,230,1],[10422,231,1],[10465,232,1],[10510,233,1],
        [10561,234,1],[10601,235,1],[10651,236,1],[10691,237,1],[10744,238,1],[10786,239,1],
        [10829,240,1],[10880,241,1],[10915,242,1],[10965,243,1],[11011,244,1],[11059,245,2],
        [11105,246,2],[11150,247,2],[11193,248,2],[11237,249,2],[11279,250,2],[11322,251,1],
        [11365,252,1],[11419,253,1],[11461,254,1],[11509,255,1],[11552,256,2],[11590,257,2],
        [11643,258,2],[11686,259,2],[11731,260,2],[11773,261,2],[11826,262,2],[11859,263,2],
        [11916,264,2],[11954,265,2],[12004,266,2],[12040,267,2],[12089,268,2],[12139,269,2],
        [12180,270,2],[12222,271,2],[12265,272,2],[12317,273,2],[12354,274,2],[12401,275,2],
        [12454,276,2],[12500,277,2],[12543,278,2],[12580,279,2],[12629,280,2],[12673,281,2],
        [12715,282,2],[12769,283,2],[12812,284,2],[12854,285,2],[12898,286,2],[12950,287,2],
        [12993,288,1],[13031,289,1],[13079,290,1],[13122,291,1],[13165,292,1],[13215,293,0],
        [13260,294,0],[13305,295,0],[13350,296,0],[13395,297,0],
        ];
        return $table;
    }

    private static function chartPulse(array $rows,int $tick): ?array {
        $lo=0;$hi=count($rows)-1;
        while($lo<=$hi){
            $mid=($lo+$hi)>>1;
            if($rows[$mid][0]===$tick)return $rows[$mid];
            if($rows[$mid][0]<$tick)$lo=$mid+1;else $hi=$mid-1;
        }
        return null;
    }

    /** garden-original-patterns-v1.emit(): rounded spawn plus the choreography motion row. */
    private function chartEmit(float $x,float $y,float $angle,int $speed,int $radius,int $ttl,int $kind,array $motion): void {
        danmaku_choreo_emit($this,(int)floor($x+0.5),(int)floor($y+0.5),(int)floor($angle+0.5),
            $speed,$radius,$ttl,$kind,$motion);
    }

    /** garden-original-patterns-v1.bossPattern(): the boss fires off the music chart. */
    private function gardenBossPattern(): void {
        $pulse=self::chartPulse(self::bossPulses(),$this->musicTick);
        if($pulse===null)return;
        $n=$pulse[1];$q=$n%16;$group=intdiv($n,16);$strong=$pulse[2];
        $x=$this->boss['x'];$y=$this->boss['y'];
        if($this->musicTick<390||$this->musicTick>12960)return;
        $this->lastCast=$this->tick;
        if($this->index===0){
            // Repeated diagonal ribbons, with the near corridor shifting between phrases.
            $sweep=[92,104,116,128,140,152,164,152][intdiv($n,2)%8];
            $this->windGate=[128,192,288,352,288,192][$group%6];
            if($q<12&&$q%2===0){
                foreach([-1,1] as $side){
                    for($i=-2;$i<=2;$i++){
                        $angle=$side<0?$sweep+$i*6:256-$sweep+$i*6;
                        $this->chartEmit($x+$side*48*DanmakuStage02Rules::Q,$y+12*DanmakuStage02Rules::Q,
                            $angle,144+($i+2)*5,3,330,$side<0?22:23,
                            ['turn'=>$side*40,'changeAge'=>110,'mode'=>1,'nextSpeed'=>160,'nextTurn'=>-$side*24]);
                    }
                }
            }
            if($q===12||$q===14){
                $opening=danmaku_choreo_direction($this,$x,$y,$this->windGate*DanmakuStage02Rules::Q,560*DanmakuStage02Rules::Q);
                for($i=0;$i<17;$i++){
                    $angle=48+$i*10;$delta=($angle-$opening+768)%512-256;
                    if(abs($delta)<=20)continue;
                    $this->chartEmit($x,$y,$angle,144,4,330,$q===12?20:21,['turn'=>$group%2?20:-20]);
                }
            }
        }elseif($this->index===1){
            // Five separate petal lobes: speed undulates around each lobe, not a plain ring.
            if($q%4===0){
                $rotation=($group*23+($q===8?18:0))%102;$gap=128+($group%3-1)*16;
                $speeds=[120,138,170,196,210,196,170,138];
                for($i=0;$i<40;$i++){
                    $angle=$i*512/40+$rotation;
                    $rounded=(int)floor($angle+0.5);
                    $delta=($rounded-$gap+768)%512-256;
                    if(abs($delta)<23)continue;
                    $this->chartEmit($x,$y,$angle,$speeds[$i%8],3,360,$q%8?23:22,
                        ['turn'=>$group%2?48:-48,'changeAge'=>105,'mode'=>1,'nextSpeed'=>156,'nextTurn'=>$group%2?-24:24]);
                }
            }
            if($strong&&$q%4===2){
                for($i=-3;$i<=3;$i++){
                    $this->chartEmit($x,$y,128+$i*13+($group%2?8:-8),152,4,320,21,['turn'=>$group%2?-36:36]);
                }
            }
        }else{
            // Three bell locations share a call, then a delayed quieter answer.
            $bell=(intdiv($n,4)+$group)%3;
            $sourceX=[112,240,368][$bell]*DanmakuStage02Rules::Q;
            $sourceY=(104+($bell===1?0:20))*DanmakuStage02Rules::Q;
            if($q%4===0||$q%4===2){
                $echo=$q%4===2;
                for($i=-7;$i<=7;$i++){
                    if(abs($i)<=1)continue;
                    $angle=128+$i*9+($group%2?10:-10);
                    $this->chartEmit($sourceX,$sourceY,$angle,$echo?144:184,$echo?3:4,340,$echo?23:20,
                        ['turn'=>($bell-1)*($echo?-28:28),'changeAge'=>96,'mode'=>1,'nextSpeed'=>160,'nextTurn'=>0]);
                }
            }
            if($strong===2&&$q===15){
                for($j=-1;$j<=1;$j+=2)for($i=0;$i<6;$i++){
                    $this->chartEmit((240+$j*136)*DanmakuStage02Rules::Q,72*DanmakuStage02Rules::Q,
                        128+$j*(24+$i*7),148,3,300,21,['turn'=>-$j*24]);
                }
            }
        }
    }

    /* ---- difficulty-normal-v1.js ---- */

    private static function delta(int $a,int $b): int {return ($a-$b+768)%512-256;}

    private static function jsRound(float $value): int {return (int)floor($value+0.5);}

    private static function normalPlans(): array {
        return [
            [['at'=>0,'kind'=>'wind','ordinal'=>0],['at'=>36,'kind'=>'wind','ordinal'=>1],['at'=>72,'kind'=>'wind','ordinal'=>2],
             ['at'=>108,'kind'=>'wind','ordinal'=>3],['at'=>144,'kind'=>'wind','ordinal'=>4],['at'=>180,'kind'=>'wind','ordinal'=>5],
             ['at'=>240,'kind'=>'windFan'],['at'=>288,'kind'=>'windFan']],
            [['at'=>0,'kind'=>'bloom','node'=>0],['at'=>48,'kind'=>'bloomEcho','node'=>0],['at'=>112,'kind'=>'bloom','node'=>2],
             ['at'=>160,'kind'=>'bloomEcho','node'=>2],['at'=>224,'kind'=>'bloom','node'=>1],['at'=>272,'kind'=>'bloomEcho','node'=>1],
             ['at'=>336,'kind'=>'weave']],
            [['at'=>0,'kind'=>'call','node'=>0],['at'=>64,'kind'=>'echo','node'=>2],['at'=>128,'kind'=>'call','node'=>2],
             ['at'=>192,'kind'=>'echo','node'=>0],['at'=>256,'kind'=>'call','node'=>1],['at'=>320,'kind'=>'echoPair'],
             ['at'=>384,'kind'=>'bellClose','node'=>1]],
        ];
    }

    private static function normalEventAt(int $index,int $time): ?array {
        if($index<0||$index>2||$time<426)return null;
        $elapsed=$time-426;$period=[384,448,480][$index];$at=$elapsed%$period;
        foreach(self::normalPlans()[$index] as $row){
            if($row['at']!==$at)continue;
            $row['cycle']=intdiv($elapsed,$period);$row['musicTick']=$time;
            return $row;
        }
        return null;
    }

    private static function normalPhaseNode(int $node,int $cycle): int {return $cycle%2&&$node!==1?2-$node:$node;}

    private static function normalPoints(int $index,array $row,array $boss): array {
        if($index===0){
            $x=$boss['x']/DanmakuStage02Rules::Q;$y=$boss['y']/DanmakuStage02Rules::Q;
            return $row['kind']==='wind'
                ?[['x'=>$x-52,'y'=>$y+12],['x'=>$x+52,'y'=>$y+12]]
                :[['x'=>$x,'y'=>$y]];
        }
        $table=$index===1?[[128,148],[240,176],[352,148]]:[[112,124],[240,104],[368,124]];
        $ids=($row['kind']==='weave'||$row['kind']==='echoPair')
            ?[0,2]
            :[self::normalPhaseNode($row['node']??0,$row['cycle'])];
        $points=[];
        foreach($ids as $i)$points[]=['x'=>$table[$i][0],'y'=>$table[$i][1],'node'=>$i,'kind'=>$row['kind']];
        return $points;
    }

    /** difficulty-normal-v1.emit(): the angle is folded into one turn before emitting. */
    private function normalEmit(float $x,float $y,int $angle,int $speed,int $radius,int $ttl,int $kind,array $motion): void {
        $rounded=((int)floor($angle+0.5)%512+512)%512;
        danmaku_choreo_emit($this,(int)floor($x+0.5),(int)floor($y+0.5),$rounded,$speed,$radius,$ttl,$kind,$motion);
    }

    private function normalPattern(): void {
        if($this->tick<36)return;
        $row=self::normalEventAt($this->index,$this->musicTick);
        if($row===null)return;
        if($this->index===0)$this->normalWind($row);
        elseif($this->index===1)$this->normalBloom($row);
        else $this->normalBell($row);
    }

    private function normalWind(array $row): void {
        $x=$this->boss['x'];$y=$this->boss['y'];
        $gate=[156,216,276,324,276,216][$row['cycle']%6];$side=$row['cycle']%2?-1:1;
        if($row['kind']==='wind'){
            $sweep=[84,96,108,120,132,144][$row['ordinal']];
            foreach([-1,1] as $sign){
                $sx=$x+$sign*52*DanmakuStage02Rules::Q;$sy=$y+12*DanmakuStage02Rules::Q;
                $center=$sign<0?$sweep:256-$sweep;
                for($k=-4;$k<=4;$k++){
                    $angle=$center+$k*8;$vector=$this->rules['directionVectors'][$angle];
                    if($vector[1]<=0)continue;
                    $landing=$sx/DanmakuStage02Rules::Q
                        +(550-$sy/DanmakuStage02Rules::Q)*$vector[0]/$vector[1];
                    if(abs($landing-$gate)<62)continue;
                    $this->normalEmit($sx,$sy,$angle,156+abs($k)*3,3,300,$sign<0?22:23,
                        ['turn'=>$sign*$side*10,'changeAge'=>96,'mode'=>1,'nextSpeed'=>168,'nextTurn'=>0]);
                }
            }
            return;
        }
        $opening=danmaku_choreo_direction($this,$x,$y,$gate*DanmakuStage02Rules::Q,550*DanmakuStage02Rules::Q);
        for($i=0;$i<27;$i++){
            $angle=40+$i*7;
            if(abs(self::delta($angle,$opening))>23)$this->normalEmit($x,$y,$angle,156,4,310,21,[]);
        }
    }

    private function normalBloom(array $row): void {
        $side=$row['cycle']%2?-1:1;
        $gate=[156,240,324,240][$row['cycle']%4];
        foreach(self::normalPoints(1,$row,$this->boss) as $point){
            $x=$point['x']*DanmakuStage02Rules::Q;$y=$point['y']*DanmakuStage02Rules::Q;
            $opening=danmaku_choreo_direction($this,$x,$y,$gate*DanmakuStage02Rules::Q,560*DanmakuStage02Rules::Q);
            if($row['kind']==='weave'){
                $node=$point['node']??0;
                for($i=-4;$i<=4;$i++){
                    $angle=128+$i*13+($node===0?8:-8);
                    if(abs(self::delta($angle,$opening))<=18)continue;
                    $this->normalEmit($x,$y,$angle,164,3,290,22,['turn'=>$node===0?12:-12]);
                }
                continue;
            }
            $echo=$row['kind']==='bloomEcho';$count=$echo?30:40;
            $rotation=($row['cycle']*11+($echo?9:0))%32;
            for($i=0;$i<$count;$i++){
                $angle=intdiv($i*512,$count)+$rotation;
                if(abs(self::delta($angle,$opening))<($echo?29:25))continue;
                $speed=$echo?[116,132,156,168,144,124][$i%6]:[128,144,176,200,176,144,128,120][$i%8];
                $this->normalEmit($x,$y,$angle,$speed,3,330,$echo?22:23,
                    ['turn'=>$echo?-$side*18:$side*24,'changeAge'=>$echo?84:96,'mode'=>1,
                     'nextSpeed'=>$echo?148:168,'nextTurn'=>$echo?0:-$side*12]);
            }
        }
    }

    private function normalBell(array $row): void {
        foreach(self::normalPoints(2,$row,$this->boss) as $point){
            $x=$point['x']*DanmakuStage02Rules::Q;$y=$point['y']*DanmakuStage02Rules::Q;
            if($row['kind']==='bellClose'){
                $gate=[176,304,240,304][$row['cycle']%4];
                $opening=danmaku_choreo_direction($this,$x,$y,$gate*DanmakuStage02Rules::Q,550*DanmakuStage02Rules::Q);
                for($i=0;$i<24;$i++){
                    $angle=36+$i*8;
                    if(abs(self::delta($angle,$opening))>24)$this->normalEmit($x,$y,$angle,152,4,320,20,[]);
                }
                continue;
            }
            // Every fan locks once at release. Moving afterwards never bends it toward the player.
            $echo=$row['kind']!=='call';
            $aim=danmaku_choreo_direction($this,$x,$y,$this->player['x'],$this->player['y']);
            $count=$row['kind']==='echoPair'?4:6;
            for($i=-$count;$i<=$count;$i++){
                $angle=$aim+$i*($echo?10:8);
                $this->normalEmit($x,$y,$angle,$echo?140:192,$echo?3:4,340,$echo?23:24,
                    $echo?['changeAge'=>84,'mode'=>1,'nextSpeed'=>184]:[]);
            }
        }
    }

    /* ---- difficulty-hard-v1.js ---- */

    private static function hardEvent(int $index,array $row): ?array {
        $n=$row[1];$q=$n%16;$group=intdiv($n,16);$kind=null;
        $node=(intdiv($n,4)+$group)%3;
        if($index===0){
            if($q<12)$kind=$q%2===0?'wind':'windEcho';
            elseif($q===12||$q===14)$kind='windClose';
        }elseif($index===1){
            if($q%8===0)$kind='bloom';
            elseif($q%8===4)$kind='pairedBloom';
            elseif($q%8===6)$kind='petalEcho';
        }elseif($index===2){
            if($q<12&&$q%4===0)$kind='call';
            elseif($q<12&&$q%4===2)$kind='echo';
            elseif($q===12)$kind='chord';
        }
        if($kind===null)return null;
        return ['musicTick'=>$row[0],'n'=>$n,'q'=>$q,'group'=>$group,'strong'=>$row[2],'kind'=>$kind,'node'=>$node];
    }

    private static function hardCue(int $index,int $time): ?array {
        foreach(self::bossPulses() as $row){
            if($row[0]<=$time)continue;
            if($row[0]-$time>36)break;
            if($row[0]<390||$row[0]>12960)continue;
            $event=self::hardEvent($index,$row);
            if($event!==null)return ['inTicks'=>$row[0]-$time]+$event;
        }
        return null;
    }

    private static function hardPoints(int $index,?array $cue,array $boss): array {
        if($cue===null)return [];
        $x=$boss['x']/DanmakuStage02Rules::Q;$y=$boss['y']/DanmakuStage02Rules::Q;
        if($index===0){
            return ($cue['kind']==='wind'||$cue['kind']==='windEcho')
                ?[['x'=>$x-52,'y'=>$y+12],['x'=>$x+52,'y'=>$y+12]]
                :[['x'=>$x,'y'=>$y]];
        }
        $bells=[[112,124],[240,104],[368,124]];
        if($index===1){
            if($cue['kind']==='bloom')return [['x'=>$x,'y'=>$y+8]];
            $points=[];
            foreach([[144,148],[336,148]] as $pair)$points[]=['x'=>$pair[0],'y'=>$pair[1]];
            return $points;
        }
        if($cue['kind']==='call')$ids=[$cue['node']];
        elseif($cue['kind']==='echo')$ids=array_values(array_filter([0,1,2],static fn(int $i): bool => $i!==$cue['node']));
        else $ids=[0,1,2];
        $points=[];
        foreach($ids as $i)$points[]=['x'=>$bells[$i][0],'y'=>$bells[$i][1],'node'=>$i,'kind'=>$cue['kind']];
        return $points;
    }

    private function hardEmit(float $x,float $y,float $angle,int $speed,int $radius,int $ttl,int $kind,array $motion): void {
        danmaku_choreo_emit($this,(int)floor($x+0.5),(int)floor($y+0.5),(int)floor($angle+0.5),$speed,$radius,$ttl,$kind,$motion);
    }

    private function hardPattern(): void {
        // Capture once at the visible 36-step source warning, never chase afterwards.
        if($this->index===2){
            $next=self::hardCue($this->index,$this->musicTick);
            if($next!==null&&$next['kind']==='call'&&$next['inTicks']===36){
                $bell=[[112,124],[240,104],[368,124]][$next['node']];
                $this->hardBellLock=[
                    'time'=>$next['musicTick'],'node'=>$next['node'],
                    'angle'=>danmaku_choreo_direction($this,$bell[0]*DanmakuStage02Rules::Q,
                        $bell[1]*DanmakuStage02Rules::Q,$this->player['x'],$this->player['y']),
                ];
            }
        }
        if($this->tick<36||$this->musicTick<390||$this->musicTick>12960)return;
        $row=self::chartPulse(self::bossPulses(),$this->musicTick);
        $cue=$row===null?null:self::hardEvent($this->index,$row);
        if($cue===null)return;
        $spawned=$this->stats['enemySpawned'];$prior=$this->lastCast;
        if($this->index===0)$this->hardWind($cue);
        elseif($this->index===1)$this->hardPetals($cue);
        else $this->hardRinging($cue);
        $this->lastCast=$this->stats['enemySpawned']===$spawned?$prior:$this->tick;
    }

    private function hardWind(array $cue): void {
        $x=$this->boss['x'];$y=$this->boss['y'];$side=$cue['group']%2?-1:1;
        $gate=[152,208,272,328,272,208][$cue['group']%6];
        if($cue['kind']==='wind'||$cue['kind']==='windEcho'){
            $sweep=[94,108,122,136,150,136][intdiv($cue['q'],2)];
            $width=$cue['kind']==='windEcho'?1:3;
            foreach([-1,1] as $sign){
                for($i=-$width;$i<=$width;$i++){
                    $angle=($sign<0?$sweep:256-$sweep)+$i*6;
                    $this->hardEmit($x+$sign*52*DanmakuStage02Rules::Q,$y+12*DanmakuStage02Rules::Q,$angle,
                        ($cue['kind']==='windEcho'?144:156)+($i+$width)*4,3,350,$sign<0?22:23,
                        ['turn'=>$sign*$side*56,'changeAge'=>96,'mode'=>1,'angle'=>-$sign*$side*10,
                         'nextSpeed'=>184,'nextTurn'=>-$sign*$side*64]);
                }
            }
            return;
        }
        $aim=danmaku_choreo_direction($this,$x,$y,$gate*DanmakuStage02Rules::Q,560*DanmakuStage02Rules::Q);
        for($j=0;$j<28;$j++){
            $angle=intdiv($j*512,28)+($cue['q']===14?8:0);
            if(abs(self::delta($angle,$aim))<=28)continue;
            $this->hardEmit($x,$y,$angle,$cue['q']===12?148:136,4,340,$cue['q']===12?20:21,
                ['turn'=>$side*16,'changeAge'=>112,'mode'=>1,'nextSpeed'=>160,'nextTurn'=>0]);
        }
    }

    private function hardPetals(array $cue): void {
        $side=$cue['group']%2?-1:1;$gate=[176,240,304,240][$cue['group']%4];
        foreach(self::hardPoints(1,$cue,$this->boss) as $node=>$point){
            $px=$point['x']*DanmakuStage02Rules::Q;$py=$point['y']*DanmakuStage02Rules::Q;
            $sourceGate=$cue['kind']==='pairedBloom'?$gate+($node===0?-24:24):$gate;
            $aim=danmaku_choreo_direction($this,$px,$py,$sourceGate*DanmakuStage02Rules::Q,560*DanmakuStage02Rules::Q);
            $rotation=($cue['group']*19+($cue['q']%8===4?26:0))%102;
            if($cue['kind']==='petalEcho'){
                $lock=danmaku_choreo_direction($this,$px,$py,$this->player['x'],$this->player['y']);
                $count=$cue['strong']?2:1;
                for($z=-$count;$z<=$count;$z++){
                    $this->hardEmit($px,$py,$lock+$z*9,152,3,310,22,
                        ['turn'=>($node?-1:1)*24,'changeAge'=>84,'mode'=>1,'angle'=>$node?-12:12,
                         'nextSpeed'=>176,'nextTurn'=>0]);
                }
                continue;
            }
            $width=$cue['kind']==='bloom'?4:2;
            for($lobe=0;$lobe<5;$lobe++)for($k=-$width;$k<=$width;$k++){
                $angle=self::jsRound($lobe*512/5)+$k*($width===4?6:9)+$rotation;
                // Preserve the downward lobe edges: a wide cut used to erase a whole petal.
                if(abs(self::delta($angle,$aim))<=($cue['kind']==='bloom'?14:12))continue;
                $speed=$width===4?180-abs($k)*10:160-abs($k)*12;
                $turn=($node?1:-1)*$side;
                $this->hardEmit($px,$py,$angle,$speed,3,370,$node%2?22:23,
                    ['turn'=>$turn*18,'accel'=>-1,'changeAge'=>96,'mode'=>1,'angle'=>$turn*18,
                     'nextSpeed'=>188,'nextTurn'=>-$turn*48]);
            }
        }
    }

    private function hardRinging(array $cue): void {
        $sign=$cue['group']%2?-1:1;$gate=[160,240,320,240][$cue['group']%4];
        foreach(self::hardPoints(2,$cue,$this->boss) as $point){
            $x=$point['x']*DanmakuStage02Rules::Q;$y=$point['y']*DanmakuStage02Rules::Q;
            if($cue['kind']==='call'){
                $lock=$this->hardBellLock;
                if($lock===null||$lock['time']!==$cue['musicTick']||$lock['node']!==$point['node'])continue;
                for($i=-6;$i<=6;$i++){
                    $this->hardEmit($x,$y,$lock['angle']+$i*8,192,4,340,24,
                        ['turn'=>($point['node']-1)*20,'changeAge'=>108,'mode'=>1,'nextSpeed'=>176,'nextTurn'=>0]);
                }
            }elseif($cue['kind']==='echo'){
                for($j=-4;$j<=4;$j++){
                    if($j===0)continue;
                    $this->hardEmit($x,$y,128+$j*13-$sign*8,128,3,370,23,
                        ['turn'=>($point['node']-1)*-36,'changeAge'=>108,'mode'=>1,
                         'angle'=>($point['node']-1)*12,'nextSpeed'=>192,'nextTurn'=>0]);
                }
            }else{
                $aim=danmaku_choreo_direction($this,$x,$y,$gate*DanmakuStage02Rules::Q,560*DanmakuStage02Rules::Q);
                for($k=0;$k<20;$k++){
                    $angle=38+$k*10;
                    if(abs(self::delta($angle,$aim))<=26)continue;
                    $this->hardEmit($x,$y,$angle,144,3,350,$point['node']===1?24:22,
                        ['turn'=>$sign*($point['node']-1)*24,'changeAge'=>96,'mode'=>1,'nextSpeed'=>168,'nextTurn'=>0]);
                }
            }
        }
    }
}

/* ------------------------------------------------------------------- stage flow */

class DanmakuStage02Flow {
    public const PRESETS=[
        'standard'=>['lives'=>3,'bombs'=>2,'power'=>16],
        'worn'=>['lives'=>2,'bombs'=>1,'power'=>12],
        'damaged'=>['lives'=>1,'bombs'=>1,'power'=>8],
        'low'=>['lives'=>2,'bombs'=>1,'power'=>0],
    ];
    public array $base;
    public string $selection='stage';
    public string $preset='standard';
    public bool $invincible=false;
    public array $rules;
    public int $tick=0;
    public int $bossTicks=0;
    public int $phaseBreaks=0;
    public array $events=[];
    public int $endingAge=0;
    public $checkpoint=null;
    public int $phaseIndex=-1;
    public string $stage='prelude';
    public int $remaining;
    public string $status='playing';
    public DanmakuStage02Sim $sim;
    public array $stats;
    public bool $usedTest=false;
    public bool $pendingDeath=false;
    public string $difficulty='easy';
    /** Optional sim factory. Only the CLI fixtures use it, to inject a scripted `fire`. */
    public $simFactory=null;

    public function __construct(array $base,string $selection='stage',string $preset='standard',
                                bool $invincible=false,$simFactory=null,string $difficulty='easy'){
        if(!isset(self::PRESETS[$preset]))throw new RuntimeException('抵达资源预设无效');
        if(!in_array($selection,['stage','boss','phase0','phase1','phase2'],true))throw new RuntimeException('练习入口无效');
        if(!in_array($difficulty,DanmakuStage02Rules::DIFFICULTIES,true))throw new RuntimeException('未知的关卡难度');
        $this->base=$base;$this->selection=$selection;$this->preset=$preset;$this->invincible=$invincible;
        $this->simFactory=$simFactory;$this->difficulty=$difficulty;
        $this->rules=DanmakuStage02Rules::difficultyRules($base,$difficulty);
        $this->phaseIndex=$selection==='stage'?-1:($selection==='boss'?0:(int)substr($selection,-1));
        $this->stage=$this->phaseIndex<0?'prelude':'opening';
        $this->remaining=$this->phaseIndex<0?DanmakuStage02Rules::PRELUDE_TICKS:DanmakuStage02Rules::OPENING_TICKS;
        $this->sim=$this->makeSim($this->phaseIndex,['invincible'=>$invincible,'power'=>self::PRESETS[$preset]['power']]);
        if($difficulty!=='easy')$this->sim->adoptDifficulty($difficulty,$this->rules);
        $this->applyPreset();
        $this->stats=&$this->sim->stats;
        $this->usedTest=$invincible;
        $this->rules=DanmakuStage02Rules::elite($this->rules,2);
        $this->prepareSim($this->sim);
        if($this->phaseIndex>=0)$this->checkpoint=$this->captureCheckpoint();
    }

    private function makeSim(int $index,array $options): DanmakuStage02Sim {
        if($this->simFactory!==null)return ($this->simFactory)($this->base,$index,$options);
        return new DanmakuStage02Sim($this->base,$index,$options);
    }

    private function applyPreset(): void {
        foreach(self::PRESETS[$this->preset] as $key=>$value)$this->sim->player[$key]=$value;
    }

    /** feedback-flow-v12.prepareSim(): elite rules for the live sim. */
    private function prepareSim(DanmakuStage02Sim $sim): void {
        $sim->rules=DanmakuStage02Rules::elite($sim->rules,2);
        $sim->recoveryPrepared=true;
    }

    public function captureCheckpoint(): array {
        return [
            'player'=>$this->sim->player,
            'stats'=>$this->stats,
            'invul'=>max(0,$this->sim->player['invulUntil']-$this->sim->tick),
            'cooldown'=>max(0,$this->sim->bombCooldownUntil-$this->sim->tick),
            'nextIds'=>[$this->sim->nextEnemy,$this->sim->nextShot,$this->sim->nextDrop],
            'index'=>max(0,$this->phaseIndex),
        ];
    }

    public function replace(int $index): void {
        $old=$this->sim;
        if($old->index>=0){
            $old->drop($old->boss['x'],$old->boss['y'],2,false);
            $old->stats['gardenPhasePower']+=2;
        }
        foreach($old->drops as $item)$old->collect($item);
        $old->drops=[];
        $next=$this->makeSim($index,['invincible'=>$old->testInvincible]);
        $next->player=$old->player;
        $next->player['px']=$old->player['x'];
        $next->player['py']=$old->player['y'];
        $next->player['invulUntil']=max(0,$old->player['invulUntil']-$old->tick);
        $next->stats=$this->stats;
        $next->nextEnemy=$old->nextEnemy;$next->nextShot=$old->nextShot;$next->nextDrop=$old->nextDrop;
        $next->bombActiveUntil=max(0,$old->bombActiveUntil-$old->tick);
        $next->bombCooldownUntil=max(0,$old->bombCooldownUntil-$old->tick);
        $next->lastBomb=max(-999,$old->lastBomb-$old->tick);
        $next->bombX=$old->bombX;$next->bombY=$old->bombY;
        $this->sim=$next;$this->stats=&$this->sim->stats;$this->phaseIndex=$index;
        if($this->difficulty!=='easy')$next->adoptDifficulty($this->difficulty,$this->rules);
        $this->prepareSim($next);
        if($old->recovery!==null)$next->recovery=$old->recovery;
    }

    public function retryBoss(): bool {
        if($this->checkpoint===null)return false;
        $checkpoint=$this->checkpoint;
        $next=$this->makeSim($checkpoint['index'],['invincible'=>$this->sim->testInvincible]);
        $next->player=$checkpoint['player'];
        $next->player['px']=$checkpoint['player']['x'];
        $next->player['py']=$checkpoint['player']['y'];
        $next->player['invulUntil']=$checkpoint['invul'];
        $next->stats=$checkpoint['stats'];
        $next->bombCooldownUntil=$checkpoint['cooldown'];
        $next->nextEnemy=$checkpoint['nextIds'][0];
        $next->nextShot=$checkpoint['nextIds'][1];
        $next->nextDrop=$checkpoint['nextIds'][2];
        $this->sim=$next;$this->stats=&$this->sim->stats;$this->phaseIndex=$checkpoint['index'];
        $this->stage='opening';$this->remaining=DanmakuStage02Rules::OPENING_TICKS;$this->status='playing';
        $this->endingAge=0;$this->bossTicks=0;$this->phaseBreaks=0;$this->usedTest=true;
        $this->events[]=['type'=>'retryBoss','tick'=>$this->tick];
        if($this->difficulty!=='easy')$next->adoptDifficulty($this->difficulty,$this->rules);
        $this->prepareSim($next);
        $this->pendingDeath=false;
        return true;
    }

    /* ---- player-recovery-v12 ---- */

    private function recoveryHidden(): bool {
        $recovery=$this->sim->recovery;
        return $recovery!==null&&($recovery['terminal']||$recovery['age']<DanmakuStage02Rules::RECOVERY_DELAY);
    }

    private function beginRecovery(): array {
        $sim=$this->sim;$sim->shots=[];
        $sim->recovery=['x'=>$sim->player['x'],'y'=>$sim->player['y'],'age'=>0,'returned'=>false,
            'terminal'=>$sim->player['lives']<=0,'cleared'=>0];
        if($sim->player['lives']>0){
            $sim->player['invulUntil']=max($sim->player['invulUntil'],
                $sim->tick+DanmakuStage02Rules::RECOVERY_DELAY+DanmakuStage02Rules::RECOVERY_PROTECT);
        }
        return $sim->recovery;
    }

    private function advanceRecovery(): void {
        $sim=$this->sim;
        if($sim->recovery===null)return;
        $recovery=$sim->recovery;$recovery['age']++;
        if(!$recovery['terminal']&&!$recovery['returned']&&$recovery['age']>=DanmakuStage02Rules::RECOVERY_DELAY){
            $recovery['returned']=true;
            $sim->player['x']=$sim->player['px']=$sim->rules['player']['startX']*DanmakuStage02Rules::Q;
            $sim->player['y']=$sim->player['py']=$sim->rules['player']['startY']*DanmakuStage02Rules::Q;
            $clear=DanmakuStage02Rules::RECOVERY_CLEAR*DanmakuStage02Rules::Q;
            $before=count($sim->enemies);$keep=[];
            foreach($sim->enemies as $enemy){
                $dx=$enemy[1]-$sim->player['x'];$dy=$enemy[2]-$sim->player['y'];
                if($dx*$dx+$dy*$dy>$clear*$clear)$keep[]=$enemy;
            }
            $sim->enemies=$keep;$recovery['cleared']+=$before-count($keep);
        }
        if(!$recovery['terminal']&&$recovery['age']>DanmakuStage02Rules::RECOVERY_DELAY
            +DanmakuStage02Rules::RECOVERY_PROTECT+24){
            $sim->recovery=null;return;
        }
        $sim->recovery=$recovery;
    }

    public function recoveryModel(): ?array {
        $recovery=$this->sim->recovery;
        if($recovery===null)return null;
        $recovery['hidden']=$this->recoveryHidden();
        $recovery['returnAge']=max(0,$recovery['age']-DanmakuStage02Rules::RECOVERY_DELAY);
        $recovery['protection']=max(0,DanmakuStage02Rules::RECOVERY_DELAY
            +DanmakuStage02Rules::RECOVERY_PROTECT-$recovery['age']);
        $recovery['delay']=DanmakuStage02Rules::RECOVERY_DELAY;
        $recovery['protectionTicks']=DanmakuStage02Rules::RECOVERY_PROTECT;
        return $recovery;
    }

    /* ---- flow ---- */

    /** feedback-flow-v12's flow wrapper. */
    public function step(array $input): string {
        DanmakuP0Sim::validateInput($input,$this->sim->rules);
        if($this->pendingDeath){
            $this->tick++;
            $this->advanceRecovery();
            if(($this->sim->recovery['age']??0)>=DanmakuStage02Rules::RECOVERY_DELAY){
                $this->status='dead';$this->stage='over';$this->pendingDeath=false;return 'dead';
            }
            return 'playing';
        }
        if($this->status!=='playing')return $this->coreStep($input);
        $this->advanceRecovery();
        $before=$this->stats['hitsTaken'];
        $hidden=$this->recoveryHidden();
        $result=$this->coreStep($hidden?['dx'=>0,'dy'=>0,'flags'=>$input['flags']&1]:$input);
        if($this->stats['hitsTaken']>$before){
            $recovery=$this->beginRecovery();
            if($recovery['terminal']){
                $this->pendingDeath=true;$this->status='playing';$this->stage='death-ending';return 'playing';
            }
        }
        return $result;
    }

    /** refined-formation-v4's music clock glue around flow-v1's state machine. */
    private function coreStep(array $input): string {
        if($this->phaseIndex>=0)$this->sim->musicTick=$this->bossTicks;
        $status=$this->flowStep($input);
        if($this->phaseIndex>=0)$this->sim->musicTick=$this->bossTicks;
        return $status;
    }

    /** flow-v1 / refined-combat-v1 Flow.prototype.step. */
    private function flowStep(array $input): string {
        DanmakuP0Sim::validateInput($input,$this->sim->rules);
        if($this->status!=='playing')return $this->status;
        $this->tick++;
        if($this->phaseIndex>=0)$this->bossTicks++;
        if($this->stage==='ending'){
            if(++$this->endingAge>=DanmakuStage02Rules::ENDING_TICKS){
                $this->status='clear';$this->stage='over';
            }
            return $this->status;
        }
        if($this->stage==='opening'||$this->stage==='transition'){
            $player=&$this->sim->player;$bounds=$this->rules['field']['playerBounds'];
            $player['px']=$player['x'];$player['py']=$player['y'];
            $player['x']=max($bounds['minX']*DanmakuStage02Rules::Q,min($bounds['maxX']*DanmakuStage02Rules::Q,$player['x']+$input['dx']));
            $player['y']=max($bounds['minY']*DanmakuStage02Rules::Q,min($bounds['maxY']*DanmakuStage02Rules::Q,$player['y']+$input['dy']));
            $player['invulUntil']=max(0,$player['invulUntil']-1);
            $this->sim->bombCooldownUntil=max(0,$this->sim->bombCooldownUntil-1);
            $this->sim->bombActiveUntil=max(0,$this->sim->bombActiveUntil-1);
            $this->sim->lastBomb=max(-999,$this->sim->lastBomb-1);
            if(--$this->remaining===0)$this->stage='active';
            return $this->status;
        }
        $result=$this->sim->step($input,true);
        if($this->phaseIndex<0)$this->remaining=max(0,DanmakuStage02Rules::PRELUDE_TICKS-$this->sim->tick);
        if($result==='prelude_clear'){
            $this->events[]=['type'=>'stage_clear','tick'=>$this->tick];
            $this->replace(0);
            $this->checkpoint=$this->captureCheckpoint();
            $this->stage='opening';$this->remaining=DanmakuStage02Rules::OPENING_TICKS;$this->bossTicks=0;
        }elseif($result==='phase_clear'){
            $this->phaseBreaks++;
            $this->events[]=['type'=>'phase_clear','index'=>$this->phaseIndex,'tick'=>$this->tick,
                'origin'=>[$this->sim->boss['x']/DanmakuStage02Rules::Q,$this->sim->boss['y']/DanmakuStage02Rules::Q]];
            if($this->phaseIndex===2||strpos($this->selection,'phase')===0){
                foreach($this->sim->drops as $item)$this->sim->collect($item);
                $this->sim->drops=[];$this->sim->enemies=[];$this->sim->shots=[];
                $this->stage='ending';$this->endingAge=0;
            }else{
                $this->replace($this->phaseIndex+1);
                $this->stage='transition';$this->remaining=DanmakuStage02Rules::TRANSITION_TICKS;
            }
        }elseif($result==='dead'||$result==='timeout'){
            $this->status=$result;$this->stage='over';
        }
        return $this->status;
    }

    /** flow-v1.stage2Score(): the garden sub-total (one point per applied boss damage). */
    public function score(): array {
        $stats=$this->stats;$rules=$this->rules;
        $parts=[
            'mobs'=>$stats['mobScore'],
            'points'=>$stats['pointScore'],
            'overflow'=>$stats['overflowScoreUnits']*$rules['stage01']['growth']['overflowPerUnit'],
            'bombOverflow'=>$stats['bombOverflowTokens']*$rules['stage01']['bomb']['overflowScore'],
            'damage'=>$stats['damage'],
            'phase'=>$this->phaseBreaks*$rules['score']['phaseBreak'],
            'graze'=>min($stats['graze'],$rules['score']['grazeBulletCap'])*$rules['score']['grazePerBullet'],
        ];
        $parts['total']=array_sum($parts);
        return $parts;
    }
}

/* ----------------------------------------------------------------- replay / entry */

function danmaku_stage02_decode(array $payload,array $base): array {
    $allowed=['stage','v','rule','assist','ticks','input','score','resources'];
    if(array_diff(array_keys($payload),$allowed)!==[]||($payload['stage']??null)!==2||($payload['v']??null)!==1){
        throw new RuntimeException('第二关回放格式或版本无效');
    }
    $rule=$payload['rule']??null;
    $difficulty=DanmakuStage02Rules::difficultyOf($rule);
    if($difficulty===null)throw new RuntimeException('第二关回放规则版本无效');
    if(!isset($payload['assist'])||!is_bool($payload['assist'])||$payload['assist']!==false){
        throw new RuntimeException('第二关只接受非辅助回放');
    }
    $rules=DanmakuStage02Rules::difficultyRules($base,$difficulty);
    if(!isset($payload['score'])||!is_int($payload['score'])||$payload['score']<0
        ||$payload['score']>DanmakuStage02Rules::scoreLimit($rules)){
        throw new RuntimeException('第二关回放分数无效');
    }
    $ticks=$payload['ticks']??null;
    $maxTicks=$rules['stage01']['maxTicks'];
    $stream=$payload['input']??null;
    if(!is_int($ticks)||$ticks<1||$ticks>$maxTicks)throw new RuntimeException('第二关回放步数无效');
    if(!is_string($stream)||strlen($stream)===0||strlen($stream)>4*(int)ceil($ticks*5/3)
        ||strlen($stream)%4!==0||!preg_match('/\A[A-Za-z0-9+\/]*={0,2}\z/D',$stream)){
        throw new RuntimeException('第二关回放编码无效');
    }
    $raw=base64_decode($stream,true);
    if($raw===false||strlen($raw)!==$ticks*5||base64_encode($raw)!==$stream){
        throw new RuntimeException('第二关回放字节长度无效');
    }
    $resources=danmaku_stage02_resources($payload['resources']??null,$rules);
    return ['ticks'=>$ticks,'raw'=>$raw,'resources'=>$resources,
        'difficulty'=>$difficulty,'rule'=>DanmakuStage02Rules::SESSION_RULES[$difficulty]];
}

/**
 * The stage-1 settlement has to be plausible: every carried value is capped by the
 * rule that could have produced it, so inflating resources is rejected up front.
 * `invul` / `cooldown` are the client's stage-1 `arrival()` offsets (pre-hand-off);
 * `x` / `y` are the stage-1 end position, defaulting to the standard spawn point.
 */
function danmaku_stage02_resources($resources,array $rules): array {
    if(!is_array($resources))throw new RuntimeException('第二关承继资源无效');
    $allowed=['lives','bombs','power','invul','cooldown','x','y'];
    if(array_diff(array_keys($resources),$allowed)!==[])throw new RuntimeException('第二关承继资源字段无效');
    foreach(['lives','bombs','power','invul','cooldown'] as $key){
        if(!isset($resources[$key])||!is_int($resources[$key]))throw new RuntimeException('第二关承继资源无效');
    }
    if($resources['lives']<1||$resources['lives']>$rules['player']['standardLives'])throw new RuntimeException('第二关承继生命无效');
    if($resources['bombs']<0||$resources['bombs']>$rules['stage01']['bomb']['stockCap'])throw new RuntimeException('第二关承继炸弹无效');
    if($resources['power']<0||$resources['power']>$rules['power05']['maxPower'])throw new RuntimeException('第二关承继火力无效');
    if($resources['invul']<0||$resources['invul']>$rules['player']['hitInvulnerabilityTicks'])throw new RuntimeException('第二关承继无敌时间无效');
    if($resources['cooldown']<0||$resources['cooldown']>$rules['stage01']['bomb']['cooldownTicks'])throw new RuntimeException('第二关承继冷却无效');
    $bounds=$rules['field']['playerBounds'];
    $x=$resources['x']??$rules['player']['startX']*DanmakuStage02Rules::Q;
    $y=$resources['y']??$rules['player']['startY']*DanmakuStage02Rules::Q;
    if(!is_int($x)||!is_int($y)
        ||$x<$bounds['minX']*DanmakuStage02Rules::Q||$x>$bounds['maxX']*DanmakuStage02Rules::Q
        ||$y<$bounds['minY']*DanmakuStage02Rules::Q||$y>$bounds['maxY']*DanmakuStage02Rules::Q){
        throw new RuntimeException('第二关承继位置无效');
    }
    return [
        'lives'=>$resources['lives'],'bombs'=>$resources['bombs'],'power'=>$resources['power'],
        'invul'=>$resources['invul'],'cooldown'=>$resources['cooldown'],'x'=>$x,'y'=>$y,
    ];
}

/**
 * flow-v1.applyArrival(s, departure, HANDOFF): the payload carries the *stage-1 arrival*
 * offsets (what `arrival(s)` returns when stage 1 clears), and the 100-tick hand-off has
 * already been paid by the time stage 2 accepts input, so both offsets are reduced by it.
 */
function danmaku_stage02_applyArrival(DanmakuStage02Flow $flow,array $resources): void {
    $sim=$flow->sim;
    $elapsed=DanmakuStage02Rules::HANDOFF_TICKS;
    $sim->player=[
        'x'=>$resources['x'],'y'=>$resources['y'],'px'=>$resources['x'],'py'=>$resources['y'],
        'lives'=>$resources['lives'],'bombs'=>$resources['bombs'],'power'=>$resources['power'],
        'invulUntil'=>max(0,$resources['invul']-$elapsed),
    ];
    $sim->bombActiveUntil=0;
    $sim->bombCooldownUntil=max(0,$resources['cooldown']-$elapsed);
    $sim->lastBomb=-999;
    $sim->lastHit=-999;
}

function danmaku_stage02_replay(array $payload,?array $base=null,bool $partial=false,bool $traceEnabled=true,array $marks=[]): array {
    $base=$base??DanmakuStage02Rules::base();
    $decoded=danmaku_stage02_decode($payload,$base);
    $flow=new DanmakuStage02Flow($base,'stage','standard',false,null,$decoded['difficulty']);
    danmaku_stage02_applyArrival($flow,$decoded['resources']);
    $raw=$decoded['raw'];$ticks=$decoded['ticks'];$trace=[];$marks=array_flip($marks);
    for($i=0;$i<$ticks;$i++){
        $at=$i*5;
        $dx=ord($raw[$at])+(ord($raw[$at+1])<<8);
        $dy=ord($raw[$at+2])+(ord($raw[$at+3])<<8);
        $input=['dx'=>$dx>=32768?$dx-65536:$dx,'dy'=>$dy>=32768?$dy-65536:$dy,'flags'=>ord($raw[$at+4])];
        $stage=$flow->stage;$phase=$flow->phaseIndex;
        if($flow->status!=='playing')throw new RuntimeException('第二关终局后追加输入');
        $flow->step($input);
        if($traceEnabled&&($i%60===0||$flow->status!=='playing'||$stage!==$flow->stage
            ||$phase!==$flow->phaseIndex||isset($marks[$i+1]))){
            $trace[]=['inputs'=>$i+1,'tick'=>$flow->tick,'status'=>$flow->status,'stage'=>$flow->stage,
                'phase'=>$flow->phaseIndex,'simTick'=>$flow->sim->tick,'bossHp'=>$flow->sim->hp,
                'snapshot'=>$flow->sim->snapshot()];
        }
    }
    $score=$flow->score();
    if(!$partial){
        if($flow->status==='playing')throw new RuntimeException('第二关回放尚未自然结束');
        if($flow->status!=='clear')throw new RuntimeException('第二关回放未通关（'.$flow->status.'）');
        if($score['total']!==$payload['score'])throw new RuntimeException('第二关重算分数不符');
    }
    $snapshot=$flow->sim->snapshot();
    return [
        'ok'=>1,
        'rule'=>$decoded['rule'],
        'difficulty'=>$decoded['difficulty'],
        'score'=>$score,
        'minms'=>(int)floor($ticks*1000/60),
        'status'=>$flow->status,
        'ticks'=>$ticks,
        'flowTick'=>$flow->tick,
        'phaseBreaks'=>$flow->phaseBreaks,
        'snapshot'=>$snapshot,
        'flow'=>[
            'tick'=>$flow->tick,'stage'=>$flow->stage,'status'=>$flow->status,
            'phaseBreaks'=>$flow->phaseBreaks,'bossTicks'=>$flow->bossTicks,
            'events'=>$flow->events,'stats'=>$flow->stats,
            'recovery'=>$flow->recoveryModel(),
        ],
        'trace'=>$trace,
    ];
}

/** Entry point for both the CLI harness and a future gamecenter verify adapter. */
function danmaku_stage02_verify(array $payload,?array $base=null,bool $traceEnabled=false): array {
    try{
        $result=danmaku_stage02_replay($payload,$base,false,$traceEnabled);
        return [
            'ok'=>1,
            'score'=>$result['score']['total'],
            'minms'=>$result['minms'],
            'status'=>$result['status'],
            'snapshot'=>$result['snapshot'],
            'parts'=>$result['score'],
            'ticks'=>$result['ticks'],
            'difficulty'=>$result['difficulty'],
            'phaseBreaks'=>$result['phaseBreaks'],
            'flow'=>$result['flow'],
        ];
    }catch(Throwable $error){
        return ['ok'=>0,'reason'=>$error->getMessage()];
    }
}
